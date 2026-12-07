use serde::Serialize;
use std::collections::{HashMap, VecDeque};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const KUNCUNG_BASE_URL: &str = "https://kuncung.pages.dev";
const DEFAULT_IP_LIST_URL: &str = "https://r2.code-hub.workers.dev/raw/pw4idqfbzfamteeh2pc";
const MAX_PROXY_ERROR_LOGS: usize = 100;
const BROWSER_USER_AGENT: &str =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyErrorLogEntry {
  pub timestamp_ms: u64,
  pub stage: String,
  pub message: String,
  pub detail: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KuncungIpEntry {
  pub ip: String,
  pub port: String,
  pub country: String,
  pub isp: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KuncungCountryCount {
  pub code: String,
  pub count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KuncungPresetData {
  pub source_url: String,
  pub ip_list_url: String,
  pub bugs: Vec<String>,
  pub workers: Vec<String>,
  pub protocols: Vec<String>,
  pub modes: Vec<String>,
  pub ip_entries: Vec<KuncungIpEntry>,
  pub countries: Vec<KuncungCountryCount>,
  pub total_ips: usize,
  pub donation_qr_url: Option<String>,
  pub fetched_at_ms: u64,
}

static PROXY_ERROR_LOGS: OnceLock<Mutex<VecDeque<ProxyErrorLogEntry>>> = OnceLock::new();

fn now_ms() -> u64 {
  SystemTime::now()
    .duration_since(UNIX_EPOCH)
    .map(|d| d.as_millis() as u64)
    .unwrap_or(0)
}

fn error_log_store() -> &'static Mutex<VecDeque<ProxyErrorLogEntry>> {
  PROXY_ERROR_LOGS.get_or_init(|| Mutex::new(VecDeque::with_capacity(MAX_PROXY_ERROR_LOGS)))
}

pub fn record_proxy_error(stage: &str, message: impl Into<String>, detail: Option<String>) {
  let msg = message.into();
  eprintln!("[proxy-error][{stage}] {msg}");
  if let Ok(mut guard) = error_log_store().lock() {
    if guard.len() >= MAX_PROXY_ERROR_LOGS {
      guard.pop_back();
    }
    guard.push_front(ProxyErrorLogEntry {
      timestamp_ms: now_ms(),
      stage: stage.to_string(),
      message: msg,
      detail,
    });
  }
}

pub fn get_proxy_error_logs() -> Vec<ProxyErrorLogEntry> {
  error_log_store()
    .lock()
    .map(|g| g.iter().cloned().collect())
    .unwrap_or_default()
}

pub fn clear_proxy_error_logs() {
  if let Ok(mut guard) = error_log_store().lock() {
    guard.clear();
  }
}

fn build_http_client() -> Result<reqwest::Client, String> {
  reqwest::Client::builder()
    .timeout(Duration::from_secs(15))
    .user_agent(BROWSER_USER_AGENT)
    .build()
    .map_err(|e| format!("Gagal membuat HTTP client: {e}"))
}

fn extract_select_block<'a>(html: &'a str, select_id: &str) -> Option<&'a str> {
  let needle_dq = format!("id=\"{select_id}\"");
  let needle_sq = format!("id='{select_id}'");
  let start = html.find(&needle_dq).or_else(|| html.find(&needle_sq))?;
  let after = &html[start..];
  let end = after.find("</select>")?;
  Some(&after[..end])
}

fn extract_select_option_values(html: &str, select_id: &str) -> Vec<String> {
  let Some(block) = extract_select_block(html, select_id) else {
    return Vec::new();
  };
  let mut values = Vec::new();
  let mut rest = block;
  while let Some(pos) = rest.find("<option") {
    rest = &rest[pos + 7..];
    let Some(tag_end) = rest.find('>') else {
      break;
    };
    let attrs = &rest[..tag_end];
    rest = &rest[tag_end + 1..];
    let val = extract_attr_value(attrs, "value");
    if let Some(v) = val {
      let trimmed = v.trim();
      if !trimmed.is_empty() && trimmed != "custom" && !values.iter().any(|x| x == trimmed) {
        values.push(trimmed.to_string());
      }
    }
  }
  values
}

fn extract_attr_value(attrs: &str, attr_name: &str) -> Option<String> {
  let dq = format!("{attr_name}=\"");
  if let Some(i) = attrs.find(&dq) {
    let after = &attrs[i + dq.len()..];
    if let Some(end) = after.find('"') {
      return Some(after[..end].to_string());
    }
  }
  let sq = format!("{attr_name}='");
  if let Some(i) = attrs.find(&sq) {
    let after = &attrs[i + sq.len()..];
    if let Some(end) = after.find('\'') {
      return Some(after[..end].to_string());
    }
  }
  None
}

fn extract_ip_list_url(html: &str) -> String {
  if let Some(fn_pos) = html.find("ambilIPPort") {
    let slice = &html[fn_pos..html.len().min(fn_pos + 800)];
    if let Some(fetch_pos) = slice.find("fetch(") {
      let after = &slice[fetch_pos + 6..];
      let quote = after.chars().find(|c| *c == '\'' || *c == '"');
      if let Some(q) = quote {
        if let Some(q_start) = after.find(q) {
          let rest = &after[q_start + 1..];
          if let Some(q_end) = rest.find(q) {
            let candidate = rest[..q_end].trim();
            if candidate.starts_with("https://") || candidate.starts_with("http://") {
              return candidate.to_string();
            }
          }
        }
      }
    }
  }
  DEFAULT_IP_LIST_URL.to_string()
}

fn extract_donation_qr_url(html: &str) -> Option<String> {
  let block_pos = html
    .find("class=\"qr-donation\"")
    .or_else(|| html.find("class='qr-donation'"))
    .or_else(|| html.find("alt=\"QRIS Donasi\""))?;
  let window_start = block_pos.saturating_sub(120);
  let window_end = (block_pos + 500).min(html.len());
  let slice = &html[window_start..window_end];
  let img_pos = slice.find("<img")?;
  let img_slice = &slice[img_pos..];
  let img_end = img_slice.find('>')?;
  let src = extract_attr_value(&img_slice[..img_end], "src")?;
  let trimmed = src.trim();
  if trimmed.starts_with("https://") || trimmed.starts_with("http://") {
    Some(trimmed.to_string())
  } else {
    None
  }
}

fn extract_output_div(html: &str) -> Option<String> {
  let marker_dq = "class=\"output\"";
  let marker_sq = "class='output'";
  let pos = html.find(marker_dq).or_else(|| html.find(marker_sq))?;
  let after = &html[pos..];
  let gt = after.find('>')?;
  let content = &after[gt + 1..];
  let close = content.find("</div>")?;
  let text = content[..close].trim();
  if text.is_empty() {
    None
  } else {
    Some(text.to_string())
  }
}

pub async fn fetch_kuncung_preset() -> Result<KuncungPresetData, String> {
  let client = match build_http_client() {
    Ok(c) => c,
    Err(e) => {
      record_proxy_error("kuncung_client", &e, None);
      return Err(e);
    }
  };

  let resp = match client.get(KUNCUNG_BASE_URL).send().await {
    Ok(r) => r,
    Err(e) => {
      let msg = format!("Gagal terhubung ke {KUNCUNG_BASE_URL}: {e}");
      record_proxy_error("kuncung_fetch_html", &msg, Some(e.to_string()));
      return Err(msg);
    }
  };

  let status = resp.status();
  if !status.is_success() {
    let msg = format!("Server {KUNCUNG_BASE_URL} mengembalikan HTTP {status}");
    record_proxy_error("kuncung_fetch_html", &msg, None);
    return Err(msg);
  }

  let html = match resp.text().await {
    Ok(t) => t,
    Err(e) => {
      let msg = format!("Gagal membaca respons HTML {KUNCUNG_BASE_URL}: {e}");
      record_proxy_error("kuncung_read_html", &msg, Some(e.to_string()));
      return Err(msg);
    }
  };

  let bugs = extract_select_option_values(&html, "bugList");
  let workers = extract_select_option_values(&html, "hostSNIList");
  let mut protocols = extract_select_option_values(&html, "jenis");
  if protocols.is_empty() {
    protocols = vec!["vless".to_string(), "trojan".to_string()];
  }
  let modes = vec![
    "normal".to_string(),
    "onering".to_string(),
    "wildcard".to_string(),
    "sni".to_string(),
  ];

  if bugs.is_empty() || workers.is_empty() {
    let msg = "Struktur HTML kuncung.pages.dev tidak berisi daftar bug/worker yang diharapkan".to_string();
    record_proxy_error(
      "kuncung_parse_html",
      &msg,
      Some(format!("bugs={}, workers={}", bugs.len(), workers.len())),
    );
    return Err(msg);
  }

  let ip_list_url = extract_ip_list_url(&html);
  let donation_qr_url = extract_donation_qr_url(&html);
  let mut ip_entries = Vec::new();
  let mut country_counts: HashMap<String, usize> = HashMap::new();
  let mut sampled_counts: HashMap<String, usize> = HashMap::new();
  let mut total_ips = 0usize;

  match client.get(&ip_list_url).send().await {
    Ok(r) if r.status().is_success() => match r.text().await {
      Ok(csv) => {
        for line in csv.lines() {
          let trimmed = line.trim();
          if trimmed.is_empty() {
            continue;
          }
          let parts: Vec<&str> = trimmed.split(',').collect();
          if parts.len() >= 2 {
            total_ips += 1;
            let cc = parts
              .get(2)
              .map(|s| s.trim().to_ascii_uppercase())
              .unwrap_or_default();
            if !cc.is_empty() {
              *country_counts.entry(cc.clone()).or_insert(0) += 1;
            }
            let cap = match cc.as_str() {
              "SG" | "US" => 100,
              _ => 35,
            };
            let cur_sampled = sampled_counts.get(&cc).copied().unwrap_or(0);
            if cur_sampled < cap && ip_entries.len() < 1500 {
              sampled_counts.insert(cc.clone(), cur_sampled + 1);
              ip_entries.push(KuncungIpEntry {
                ip: parts[0].trim().to_string(),
                port: parts[1].trim().to_string(),
                country: cc,
                isp: parts.get(3).map(|s| s.trim()).unwrap_or("").to_string(),
              });
            }
          }
        }
      }
      Err(e) => {
        record_proxy_error(
          "kuncung_read_ips",
          format!("Gagal membaca daftar IP:PORT dari {ip_list_url}: {e}"),
          Some(e.to_string()),
        );
      }
    },
    Ok(r) => {
      record_proxy_error(
        "kuncung_fetch_ips",
        format!("Daftar IP:PORT {ip_list_url} mengembalikan HTTP {}", r.status()),
        None,
      );
    }
    Err(e) => {
      record_proxy_error(
        "kuncung_fetch_ips",
        format!("Gagal mengambil daftar IP:PORT dari {ip_list_url}: {e}"),
        Some(e.to_string()),
      );
    }
  }

  let mut countries: Vec<KuncungCountryCount> = country_counts
    .into_iter()
    .map(|(code, count)| KuncungCountryCount { code, count })
    .collect();
  countries.sort_by(|a, b| {
    let a_rank = if a.code == "SG" { 2 } else if a.code == "US" { 1 } else { 0 };
    let b_rank = if b.code == "SG" { 2 } else if b.code == "US" { 1 } else { 0 };
    b_rank.cmp(&a_rank).then_with(|| b.count.cmp(&a.count))
  });

  Ok(KuncungPresetData {
    source_url: KUNCUNG_BASE_URL.to_string(),
    ip_list_url,
    bugs,
    workers,
    protocols,
    modes,
    ip_entries,
    countries,
    total_ips,
    donation_qr_url,
    fetched_at_ms: now_ms(),
  })
}

pub async fn generate_kuncung_proxy(
  domain: &str,
  host: &str,
  path: &str,
  protocol: &str,
  mode: &str,
) -> Result<String, String> {
  let clean_domain = domain.trim();
  let clean_host = host.trim();
  let raw_path = path.trim();
  if clean_domain.is_empty() || clean_host.is_empty() || raw_path.is_empty() {
    let msg = "Domain bug, worker, dan path IP:PORT wajib diisi".to_string();
    record_proxy_error("kuncung_generate_validate", &msg, None);
    return Err(msg);
  }
  let normalized_path = if raw_path.starts_with('/') {
    raw_path.to_string()
  } else {
    format!("/{raw_path}")
  };

  let endpoint = format!("{KUNCUNG_BASE_URL}/api{normalized_path}");
  let client = match build_http_client() {
    Ok(c) => c,
    Err(e) => {
      record_proxy_error("kuncung_client", &e, None);
      return Err(e);
    }
  };

  let resp = match client
    .get(&endpoint)
    .query(&[
      ("domain", clean_domain),
      ("host", clean_host),
      ("type", protocol.trim()),
      ("mode", mode.trim()),
    ])
    .send()
    .await
  {
    Ok(r) => r,
    Err(e) => {
      let msg = format!("Gagal memanggil generator kuncung.pages.dev: {e}");
      record_proxy_error("kuncung_generate_http", &msg, Some(endpoint));
      return Err(msg);
    }
  };

  let status = resp.status();
  if !status.is_success() {
    let msg = format!("Endpoint generator kuncung.pages.dev mengembalikan HTTP {status}");
    record_proxy_error("kuncung_generate_http", &msg, Some(endpoint));
    return Err(msg);
  }

  let html = match resp.text().await {
    Ok(t) => t,
    Err(e) => {
      let msg = format!("Gagal membaca hasil generator kuncung.pages.dev: {e}");
      record_proxy_error("kuncung_generate_read", &msg, Some(e.to_string()));
      return Err(msg);
    }
  };

  match extract_output_div(&html) {
    Some(uri) => Ok(uri),
    None => {
      let msg = "Respons generator kuncung.pages.dev tidak berisi URI konfigurasi".to_string();
      record_proxy_error(
        "kuncung_generate_parse",
        &msg,
        Some(html.chars().take(240).collect()),
      );
      Err(msg)
    }
  }
}
