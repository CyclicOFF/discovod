use std::sync::atomic::{AtomicBool, Ordering};
use sysinfo::{ProcessesToUpdate, System};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, State, UserAttentionType, WindowEvent,
};
use tauri_plugin_autostart::MacosLauncher;

struct AppDesktopState {
    close_to_tray: AtomicBool,
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn match_known_game(proc_name: &str) -> Option<&'static str> {
    let lower = proc_name.to_ascii_lowercase();
    let table: &[(&str, &str)] = &[
        ("cs2.exe", "Counter-Strike 2"),
        ("dota2.exe", "Dota 2"),
        ("javaw.exe", "Minecraft"),
        ("minecraft.windows.exe", "Minecraft"),
        ("escapefromtarkov.exe", "Escape from Tarkov"),
        ("valorant-win64-shipping.exe", "VALORANT"),
        ("fortniteclient-win64-shipping.exe", "Fortnite"),
        ("gta5.exe", "Grand Theft Auto V"),
        ("gta5_enhanced.exe", "Grand Theft Auto V"),
        ("cyberpunk2077.exe", "Cyberpunk 2077"),
        ("eldenring.exe", "ELDEN RING"),
        ("r5apex.exe", "Apex Legends"),
        ("rustclient.exe", "Rust"),
        ("terraria.exe", "Terraria"),
        ("league of legends.exe", "League of Legends"),
        ("overwatch.exe", "Overwatch 2"),
        ("wow.exe", "World of Warcraft"),
        ("pathofexile.exe", "Path of Exile"),
        ("pathofexilex64.exe", "Path of Exile"),
        ("pathofexile2.exe", "Path of Exile 2"),
        ("factorio.exe", "Factorio"),
        ("helldivers2.exe", "HELLDIVERS 2"),
        ("deadlock.exe", "Deadlock"),
        ("robloxplayerbeta.exe", "Roblox"),
        ("witcher3.exe", "The Witcher 3"),
        ("rdr2.exe", "Red Dead Redemption 2"),
        ("pubg-win64-shipping.exe", "PUBG: BATTLEGROUNDS"),
        ("tslgame.exe", "PUBG: BATTLEGROUNDS"),
        ("stalcraft.exe", "STALCRAFT"),
        ("blender.exe", "Blender"),
        ("code.exe", "Visual Studio Code"),
    ];
    for &(exe, label) in table {
        if lower == exe {
            return Some(label);
        }
    }
    None
}

#[tauri::command]
fn detect_running_game(custom_games: Option<Vec<(String, String)>>) -> Option<String> {
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    let custom = custom_games.unwrap_or_default();

    for process in sys.processes().values() {
        let name = process.name().to_string_lossy();
        let lower = name.to_ascii_lowercase();
        for (exe, label) in &custom {
            if lower == exe.trim().to_ascii_lowercase() {
                return Some(label.clone());
            }
        }
    }

    for process in sys.processes().values() {
        let name = process.name().to_string_lossy();
        if let Some(label) = match_known_game(&name) {
            return Some(label.to_string());
        }
    }
    None
}

#[tauri::command]
fn detect_streaming_software() -> Option<String> {
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    for process in sys.processes().values() {
        let lower = process.name().to_string_lossy().to_ascii_lowercase();
        if lower == "obs64.exe" || lower == "obs32.exe" {
            return Some("OBS Studio".to_string());
        }
        if lower == "streamlabs desktop.exe" || lower == "streamlabs obs.exe" {
            return Some("Streamlabs".to_string());
        }
        if lower == "xsplit.core.exe" {
            return Some("XSplit".to_string());
        }
    }
    None
}

#[cfg(target_os = "windows")]
fn visible_window_titles() -> Vec<(u32, String)> {
    use windows_sys::Win32::Foundation::{BOOL, HWND, LPARAM};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId, IsWindowVisible,
    };

    unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
        if IsWindowVisible(hwnd) != 0 {
            let len = GetWindowTextLengthW(hwnd);
            if len > 0 {
                let mut pid: u32 = 0;
                GetWindowThreadProcessId(hwnd, &mut pid);
                if pid != 0 {
                    let mut buf = vec![0u16; (len + 1) as usize];
                    let copied = GetWindowTextW(hwnd, buf.as_mut_ptr(), len + 1);
                    if copied > 0 {
                        let title = String::from_utf16_lossy(&buf[..copied as usize]);
                        let list = &mut *(lparam as *mut Vec<(u32, String)>);
                        list.push((pid, title));
                    }
                }
            }
        }
        1
    }

    let mut titles: Vec<(u32, String)> = Vec::new();
    unsafe {
        EnumWindows(Some(enum_proc), &mut titles as *mut Vec<(u32, String)> as LPARAM);
    }
    titles
}

#[tauri::command]
fn detect_listening_music() -> Option<String> {
    #[cfg(target_os = "windows")]
    {
        let mut sys = System::new();
        sys.refresh_processes(ProcessesToUpdate::All, true);
        let players = [
            "spotify.exe",
            "yandexmusic.exe",
            "yandex music.exe",
            "aimp.exe",
            "foobar2000.exe",
            "musicbee.exe",
            "applemusic.exe",
        ];
        let ignored_titles = [
            "spotify",
            "spotify free",
            "spotify premium",
            "яндекс музыка",
            "yandex music",
            "aimp",
            "foobar2000",
            "musicbee",
            "apple music",
            "angle",
            "drag",
        ];
        let titles = visible_window_titles();
        for (pid, raw_title) in titles {
            let title = raw_title.trim();
            if title.is_empty() {
                continue;
            }
            let lower_title = title.to_ascii_lowercase();
            if ignored_titles.contains(&lower_title.as_str()) {
                continue;
            }
            if !title.contains(" - ") && !title.contains(" — ") {
                continue;
            }
            if let Some(proc_info) = sys.process(sysinfo::Pid::from_u32(pid)) {
                let proc_name = proc_info.name().to_string_lossy().to_ascii_lowercase();
                if players.contains(&proc_name.as_str()) {
                    let cleaned = title
                        .trim_end_matches(" - AIMP")
                        .trim_end_matches(" - foobar2000")
                        .trim_end_matches(" - MusicBee")
                        .trim_end_matches(" — Яндекс Музыка")
                        .trim_end_matches(" - Яндекс Музыка")
                        .trim();
                    if !cleaned.is_empty() {
                        return Some(cleaned.chars().take(64).collect());
                    }
                }
            }
        }
        None
    }
    #[cfg(not(target_os = "windows"))]
    {
        None
    }
}

#[cfg(target_os = "windows")]
fn visible_window_pids() -> std::collections::HashSet<u32> {
    use std::collections::HashSet;
    use windows_sys::Win32::Foundation::{BOOL, HWND, LPARAM};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowTextLengthW, GetWindowThreadProcessId, IsWindowVisible,
    };

    unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
        if IsWindowVisible(hwnd) != 0 && GetWindowTextLengthW(hwnd) > 0 {
            let mut pid: u32 = 0;
            GetWindowThreadProcessId(hwnd, &mut pid);
            if pid != 0 {
                let set = &mut *(lparam as *mut HashSet<u32>);
                set.insert(pid);
            }
        }
        1
    }

    let mut pids = HashSet::new();
    unsafe {
        EnumWindows(Some(enum_proc), &mut pids as *mut HashSet<u32> as LPARAM);
    }
    pids
}

#[tauri::command]
fn list_running_processes() -> Vec<String> {
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    let mut set = std::collections::BTreeSet::new();

    #[cfg(target_os = "windows")]
    let visible_pids = visible_window_pids();

    let ignored = [
        "explorer.exe",
        "applicationframehost.exe",
        "textinputhost.exe",
        "shellexperiencehost.exe",
        "searchhost.exe",
        "systemsettings.exe",
        "startmenuexperiencehost.exe",
        "lockapp.exe",
        "discovod.exe",
        "msedgewebview2.exe",
    ];

    for (pid, process) in sys.processes() {
        #[cfg(target_os = "windows")]
        if !visible_pids.contains(&pid.as_u32()) {
            continue;
        }
        let name = process.name().to_string_lossy().to_string();
        let lower = name.to_ascii_lowercase();
        if lower.ends_with(".exe") && !ignored.contains(&lower.as_str()) {
            set.insert(name);
        }
    }
    set.into_iter().collect()
}

#[tauri::command]
fn set_close_to_tray(enabled: bool, state: State<AppDesktopState>) {
    state.close_to_tray.store(enabled, Ordering::Relaxed);
}

#[tauri::command]
fn set_unread_badge(count: u32, app: AppHandle) {
    if let Some(tray) = app.tray_by_id("main-tray") {
        let tooltip = if count > 0 {
            format!("Дисковод ({} непрочитанных)", count)
        } else {
            "Дисковод".to_string()
        };
        let _ = tray.set_tooltip(Some(tooltip));
    }
    if let Some(window) = app.get_webview_window("main") {
        let badge = if count > 0 { Some(count as i64) } else { None };
        let _ = window.set_badge_count(badge);
        let title = if count > 0 {
            format!("({}) Дисковод", count)
        } else {
            "Дисковод".to_string()
        };
        let _ = window.set_title(&title);
    }
}

#[tauri::command]
fn flash_window(app: AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let focused = window.is_focused().unwrap_or(false);
        if !focused {
            let _ = window.request_user_attention(Some(UserAttentionType::Informational));
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppDesktopState {
            close_to_tray: AtomicBool::new(true),
        })
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            detect_running_game,
            detect_streaming_software,
            detect_listening_music,
            list_running_processes,
            set_close_to_tray,
            set_unread_badge,
            flash_window
        ])
        .setup(|app| {
            let show_item =
                MenuItem::with_id(app, "show", "Открыть Дисковод", true, None::<&str>)?;
            let mute_item =
                MenuItem::with_id(app, "toggle_mute", "Микрофон (вкл/выкл)", true, None::<&str>)?;
            let deafen_item =
                MenuItem::with_id(app, "toggle_deafen", "Звук (вкл/выкл)", true, None::<&str>)?;
            let separator = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(app, "quit", "Выйти", true, None::<&str>)?;

            let menu = Menu::with_items(
                app,
                &[&show_item, &mute_item, &deafen_item, &separator, &quit_item],
            )?;

            let mut tray_builder = TrayIconBuilder::with_id("main-tray")
                .menu(&menu)
                .tooltip("Дисковод")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main_window(app),
                    "toggle_mute" => {
                        let _ = app.emit("tray-toggle-mute", ());
                    }
                    "toggle_deafen" => {
                        let _ = app.emit("tray-toggle-deafen", ());
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            tray_builder.build(app)?;

            #[cfg(target_os = "windows")]
            if let Some(main_win) = app.get_webview_window("main") {
                let _ = main_win.with_webview(|webview| unsafe {
                    use webview2_com::Microsoft::Web::WebView2::Win32::{
                        COREWEBVIEW2_PERMISSION_KIND_CAMERA,
                        COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ,
                        COREWEBVIEW2_PERMISSION_KIND_MICROPHONE,
                        COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS,
                        COREWEBVIEW2_PERMISSION_STATE_ALLOW,
                    };
                    use webview2_com::PermissionRequestedEventHandler;

                    if let Ok(core) = webview.controller().CoreWebView2() {
                        let mut token = 0i64;
                        let handler = PermissionRequestedEventHandler::create(Box::new(
                            |_sender, args| {
                                if let Some(args) = args {
                                    let mut kind = Default::default();
                                    if args.PermissionKind(&mut kind).is_ok() {
                                        if kind == COREWEBVIEW2_PERMISSION_KIND_MICROPHONE
                                            || kind == COREWEBVIEW2_PERMISSION_KIND_CAMERA
                                            || kind == COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS
                                            || kind == COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ
                                        {
                                            let _ = args.SetState(COREWEBVIEW2_PERMISSION_STATE_ALLOW);
                                        }
                                    }
                                }
                                Ok(())
                            },
                        ));
                        let _ = core.add_PermissionRequested(&handler, &mut token);
                    }
                });
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    let state = window.state::<AppDesktopState>();
                    if state.close_to_tray.load(Ordering::Relaxed) {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Discovod Desktop");
}
