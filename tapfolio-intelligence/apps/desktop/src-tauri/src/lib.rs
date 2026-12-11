use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use sysinfo::{Disks, System};
use tauri::Emitter;

const KEYCHAIN_SERVICE: &str = "me.tapfolio.intelligence";
static PULL_CANCELLED: AtomicBool = AtomicBool::new(false);

#[derive(Serialize)]
pub struct SystemResources {
    pub total_ram_gb: f64,
    pub available_ram_gb: f64,
    pub available_disk_gb: f64,
    pub cpu_cores: usize,
    pub os_arch: String,
    pub os_name: String,
    pub ollama_binary_found: bool,
}

#[derive(Serialize, Clone)]
pub struct PullProgressEvent {
    pub model: String,
    pub status: String,
    pub completed: u64,
    pub total: u64,
    pub percent: f64,
}

#[tauri::command]
fn store_secure_credential(key: String, value: String) -> Result<(), String> {
    let entry = keyring::Entry::new(KEYCHAIN_SERVICE, &key)
        .map_err(|e| format!("Keychain unavailable: {}", e))?;
    entry
        .set_password(&value)
        .map_err(|e| format!("Failed to store credential in OS Keychain: {}", e))
}

#[tauri::command]
fn get_secure_credential(key: String) -> Result<Option<String>, String> {
    let entry = keyring::Entry::new(KEYCHAIN_SERVICE, &key)
        .map_err(|e| format!("Keychain unavailable: {}", e))?;
    match entry.get_password() {
        Ok(pw) => Ok(Some(pw)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("Failed to read credential from OS Keychain: {}", e)),
    }
}

#[tauri::command]
fn delete_secure_credential(key: String) -> Result<(), String> {
    let entry = keyring::Entry::new(KEYCHAIN_SERVICE, &key)
        .map_err(|e| format!("Keychain unavailable: {}", e))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("Failed to delete credential from OS Keychain: {}", e)),
    }
}

#[tauri::command]
fn check_local_system_resources() -> SystemResources {
    let mut sys = System::new_all();
    sys.refresh_all();

    let disks = Disks::new_with_refreshed_list();
    let max_avail_bytes = disks
        .list()
        .iter()
        .map(|d| d.available_space())
        .max()
        .unwrap_or(0);

    let total_ram_gb = (sys.total_memory() as f64) / (1024.0 * 1024.0 * 1024.0);
    let available_ram_gb = (sys.available_memory() as f64) / (1024.0 * 1024.0 * 1024.0);
    let available_disk_gb = (max_avail_bytes as f64) / (1024.0 * 1024.0 * 1024.0);

    let ollama_binary_found = std::process::Command::new("ollama")
        .arg("--version")
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false);

    SystemResources {
        total_ram_gb: (total_ram_gb * 10.0).round() / 10.0,
        available_ram_gb: (available_ram_gb * 10.0).round() / 10.0,
        available_disk_gb: (available_disk_gb * 10.0).round() / 10.0,
        cpu_cores: sys.cpus().len(),
        os_arch: std::env::consts::ARCH.to_string(),
        os_name: std::env::consts::OS.to_string(),
        ollama_binary_found,
    }
}

#[tauri::command]
async fn detect_ollama_runtime(endpoint: Option<String>) -> Result<serde_json::Value, String> {
    let base = endpoint
        .unwrap_or_else(|| "http://127.0.0.1:11434".to_string())
        .trim_end_matches('/')
        .to_string();

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(3))
        .build()
        .map_err(|e| e.to_string())?;

    let tags_res = client
        .get(format!("{}/api/tags", base))
        .send()
        .await
        .map_err(|e| format!("Ollama offline at {}: {}", base, e))?;

    let mut json: serde_json::Value = tags_res.json().await.map_err(|e| e.to_string())?;

    if let Ok(ver_res) = client.get(format!("{}/api/version", base)).send().await {
        if let Ok(ver_json) = ver_res.json::<serde_json::Value>().await {
            if let Some(obj) = json.as_object_mut() {
                obj.insert("version".to_string(), ver_json["version"].clone());
            }
        }
    }

    Ok(json)
}

#[tauri::command]
fn cancel_ollama_pull() {
    PULL_CANCELLED.store(true, Ordering::SeqCst);
}

#[tauri::command]
async fn ollama_pull_model(
    app: tauri::AppHandle,
    model: String,
    endpoint: Option<String>,
) -> Result<String, String> {
    PULL_CANCELLED.store(false, Ordering::SeqCst);
    let base = endpoint
        .unwrap_or_else(|| "http://127.0.0.1:11434".to_string())
        .trim_end_matches('/')
        .to_string();

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(600))
        .build()
        .map_err(|e| e.to_string())?;

    let mut res = client
        .post(format!("{}/api/pull", base))
        .json(&serde_json::json!({ "name": model, "stream": true }))
        .send()
        .await
        .map_err(|e| format!("Failed to start Ollama download: {}", e))?;

    if !res.status().is_success() {
        let err_text = res.text().await.unwrap_or_default();
        return Err(format!("Ollama pull failed: {}", err_text));
    }

    let mut buffer = String::new();
    while let Some(chunk) = res.chunk().await.map_err(|e| e.to_string())? {
        if PULL_CANCELLED.load(Ordering::SeqCst) {
            return Err("Download cancelled by user.".to_string());
        }
        buffer.push_str(&String::from_utf8_lossy(&chunk));
        while let Some(pos) = buffer.find('\n') {
            let line = buffer[..pos].trim().to_string();
            buffer = buffer[pos + 1..].to_string();
            if line.is_empty() {
                continue;
            }
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&line) {
                if let Some(err) = val["error"].as_str() {
                    return Err(err.to_string());
                }
                let status = val["status"].as_str().unwrap_or("downloading").to_string();
                let completed = val["completed"].as_u64().unwrap_or(0);
                let total = val["total"].as_u64().unwrap_or(0);
                let percent = if total > 0 {
                    ((completed as f64 / total as f64) * 100.0).min(100.0)
                } else {
                    0.0
                };
                let _ = app.emit(
                    "ollama-pull-progress",
                    PullProgressEvent {
                        model: model.clone(),
                        status,
                        completed,
                        total,
                        percent,
                    },
                );
            }
        }
    }

    Ok("success".to_string())
}

#[tauri::command]
async fn ollama_delete_model(model: String, endpoint: Option<String>) -> Result<(), String> {
    let base = endpoint
        .unwrap_or_else(|| "http://127.0.0.1:11434".to_string())
        .trim_end_matches('/')
        .to_string();

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?;

    let res = client
        .delete(format!("{}/api/delete", base))
        .json(&serde_json::json!({ "name": model }))
        .send()
        .await
        .map_err(|e| format!("Failed to delete model: {}", e))?;

    if !res.status().is_success() {
        let err_text = res.text().await.unwrap_or_default();
        return Err(format!("Ollama delete failed: {}", err_text));
    }
    Ok(())
}

#[derive(Serialize)]
pub struct HttpResponsePayload {
    pub status: u16,
    pub body: String,
    pub token_header: Option<String>,
}

#[tauri::command]
async fn tapfolio_http_request(
    url: String,
    method: String,
    headers: Option<std::collections::HashMap<String, String>>,
    body: Option<String>,
) -> Result<HttpResponsePayload, String> {
    let parsed = reqwest::Url::parse(&url).map_err(|e| format!("Invalid URL: {}", e))?;
    let host = parsed.host_str().unwrap_or("");
    let is_allowed = matches!(
        host,
        "www.tapfolio.me" | "tapfolio.me" | "localhost" | "127.0.0.1"
    );
    if !is_allowed {
        return Err(format!("Blocked untrusted host: {}", host));
    }

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;

    let req_method = reqwest::Method::from_bytes(method.to_uppercase().as_bytes())
        .map_err(|e| format!("Invalid HTTP method: {}", e))?;

    let mut req = client.request(req_method, parsed);
    if let Some(hdrs) = headers {
        for (k, v) in hdrs {
            req = req.header(&k, &v);
        }
    }
    if let Some(b) = body {
        req = req.body(b);
    }

    let res = req.send().await.map_err(|e| format!("Network error: {}", e))?;
    let status = res.status().as_u16();
    let token_header = res
        .headers()
        .get("x-pertap-token")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());
    let text = res.text().await.map_err(|e| e.to_string())?;

    Ok(HttpResponsePayload {
        status,
        body: text,
        token_header,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            check_local_system_resources,
            detect_ollama_runtime,
            cancel_ollama_pull,
            ollama_pull_model,
            ollama_delete_model,
            store_secure_credential,
            get_secure_credential,
            delete_secure_credential,
            tapfolio_http_request
        ])
        .run(tauri::generate_context!())
        .expect("error while running Tapfolio Intelligence");
}
