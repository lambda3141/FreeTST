use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, State, WebviewUrl, WebviewWindowBuilder, Window};

struct PendingWindowFiles(Mutex<HashMap<String, String>>);

static NEXT_WINDOW_ID: AtomicU64 = AtomicU64::new(1);

fn normalize_existing_path(raw: &str) -> Option<String> {
    let path = PathBuf::from(raw);
    if !path.exists() || !path.is_file() {
        return None;
    }
    if let Ok(canon) = path.canonicalize() {
        let s = canon.to_string_lossy().to_string();
        return Some(s.strip_prefix(r"\\?\").unwrap_or(&s).to_string());
    }
    Some(raw.to_string())
}

#[tauri::command]
fn get_startup_file(window: Window, state: State<PendingWindowFiles>) -> Option<String> {
    let mut guard = state.0.lock().ok()?;
    guard.remove(window.label())
}

#[tauri::command]
fn open_file_in_new_window(
    app: AppHandle,
    window: Window,
    state: State<PendingWindowFiles>,
    file_path: String,
) -> Result<String, String> {
    let normalized = normalize_existing_path(&file_path)
        .ok_or_else(|| format!("File not found: {}", file_path))?;

    let file_name = PathBuf::from(&normalized)
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "FreeTST".to_string());

    let label = format!("doc-{}", NEXT_WINDOW_ID.fetch_add(1, Ordering::Relaxed));

    {
        let mut guard = state
            .0
            .lock()
            .map_err(|_| "Failed to lock window state".to_string())?;
        guard.insert(label.clone(), normalized);
    }

    let mut builder = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("index.html".into()))
        .title(format!("FreeTST - {}", file_name))
        .inner_size(1200.0, 800.0)
        .min_inner_size(800.0, 560.0)
        .resizable(true);

    if let (Ok(pos), Ok(scale)) = (window.outer_position(), window.scale_factor()) {
        if scale > 0.0 {
            let x = (pos.x as f64 / scale) + 32.0;
            let y = (pos.y as f64 / scale) + 32.0;
            builder = builder.position(x, y);
        }
    }

    if let Err(err) = builder.build() {
        if let Ok(mut guard) = state.0.lock() {
            guard.remove(&label);
        }
        return Err(format!("Failed to open new window: {}", err));
    }

    Ok(label)
}

#[tauri::command]
fn open_new_blank_window(app: AppHandle, window: Window) -> Result<String, String> {
    let label = format!("doc-{}", NEXT_WINDOW_ID.fetch_add(1, Ordering::Relaxed));

    let mut builder = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("index.html".into()))
        .title("FreeTST - Untitled.tst")
        .inner_size(1200.0, 800.0)
        .min_inner_size(800.0, 560.0)
        .resizable(true);

    if let (Ok(pos), Ok(scale)) = (window.outer_position(), window.scale_factor()) {
        if scale > 0.0 {
            let x = (pos.x as f64 / scale) + 32.0;
            let y = (pos.y as f64 / scale) + 32.0;
            builder = builder.position(x, y);
        }
    }

    builder
        .build()
        .map_err(|err| format!("Failed to open new window: {}", err))?;

    Ok(label)
}

fn find_cli_tst_arg() -> Option<String> {
    for arg in std::env::args().skip(1) {
        if arg.starts_with('-') {
            continue;
        }
        if let Some(normalized) = normalize_existing_path(&arg) {
            return Some(normalized);
        }
    }
    None
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut initial_files = HashMap::new();
    if let Some(initial_file) = find_cli_tst_arg() {
        initial_files.insert("main".to_string(), initial_file);
    }

    tauri::Builder::default()
        .manage(PendingWindowFiles(Mutex::new(initial_files)))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            get_startup_file,
            open_file_in_new_window,
            open_new_blank_window
        ])
        .run(tauri::generate_context!())
        .expect("error while running FreeTST");
}
