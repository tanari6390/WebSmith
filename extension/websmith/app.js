'use strict';
/*
 * WebSmith extension for db_designer (generic extension host).
 * Talks to the host only through the generic bridge:
 *   dbx-request / dbx-response postMessage protocol.
 * Methods used: getSchema, storageGet, storageSet, notify,
 *               runProcess, writeTextFile, readTextFile.
 */

const PARENT_ORIGIN = 'http://app.local';
let requestSeq = 0;
const pending = new Map();

window.addEventListener('message', (event) => {
  if (event.origin !== PARENT_ORIGIN) return;
  const data = event.data;
  if (!data || data.kind !== 'dbx-response') return;
  const entry = pending.get(data.requestId);
  if (!entry) return;
  pending.delete(data.requestId);
  if (data.ok) entry.resolve(data.result);
  else entry.reject(new Error(data.error || 'host call failed'));
});

function call(method, params) {
  const requestId = `req-${++requestSeq}`;
  return new Promise((resolve, reject) => {
    pending.set(requestId, { resolve, reject });
    window.parent.postMessage({ kind: 'dbx-request', requestId, method, params }, PARENT_ORIGIN);
    setTimeout(() => {
      if (pending.has(requestId)) {
        pending.delete(requestId);
        reject(new Error(`timeout: ${method}`));
      }
    }, 300000);
  });
}

// ---------------------------------------------------------------- settings
const DEFAULT_SETTINGS = {
  distro: '',
  cliDir: '~/websmith/ddl-converter',
  workDir: '~/websmith-work',
  apps: [],
};
let settings = { ...DEFAULT_SETTINGS };
let schema = null;
let wslHome = null; // e.g. /home/user (probed via whoami)

const $ = (id) => document.getElementById(id);

async function saveSettings() {
  settings.distro = $('distro').value.trim();
  settings.cliDir = $('cliDir').value.trim() || DEFAULT_SETTINGS.cliDir;
  settings.workDir = $('workDir').value.trim() || DEFAULT_SETTINGS.workDir;
  await call('storageSet', { key: 'settings', value: settings });
  renderApps();
  renderCommand();
}

function expandHome(wslPath) {
  if (!wslHome) return wslPath;
  if (wslPath === '~') return wslHome;
  if (wslPath.startsWith('~/')) return wslHome + wslPath.slice(1);
  return wslPath;
}

function uncPath(wslAbsPath) {
  // \\wsl$\<distro>\<path> lets the Windows host write into the WSL filesystem
  return `\\\\wsl$\\${settings.distro}${wslAbsPath.replace(/\//g, '\\')}`;
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

// ------------------------------------------------------------------- DDL
function sqlEscape(value) {
  return String(value).replace(/'/g, "''");
}

function columnType(col) {
  const base = (col.type || 'varchar').trim();
  const length = (col.length || '').trim();
  if (!length) return base;
  const lower = base.toLowerCase();
  if (lower.includes('(')) return base;
  if (['varchar', 'char', 'character varying', 'decimal', 'numeric'].includes(lower)) {
    return `${base}(${length})`;
  }
  return base;
}

function buildDdl(schemaData) {
  const lines = [];
  for (const table of schemaData.tables || []) {
    const cols = table.columns || [];
    const pkCols = cols.filter((c) => c.isPrimaryKey);
    const defs = cols.map((col) => {
      let def = `  ${col.name} ${columnType(col)}`;
      if (!col.isNullable && !col.isPrimaryKey) def += ' NOT NULL';
      if (col.defaultValue) def += ` DEFAULT ${col.defaultValue}`;
      return def;
    });
    if (pkCols.length === 1) {
      const idx = cols.indexOf(pkCols[0]);
      defs[idx] += ' PRIMARY KEY';
    } else if (pkCols.length > 1) {
      defs.push(`  PRIMARY KEY (${pkCols.map((c) => c.name).join(', ')})`);
    }
    lines.push(`CREATE TABLE ${table.name} (`);
    lines.push(defs.join(',\n'));
    lines.push(');');
    if (table.comment) {
      lines.push(`COMMENT ON TABLE ${table.name} IS '${sqlEscape(table.comment)}';`);
    }
    for (const col of cols) {
      if (col.comment) {
        lines.push(`COMMENT ON COLUMN ${table.name}.${col.name} IS '${sqlEscape(col.comment)}';`);
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

function buildDefinition(selectedTable, kind) {
  if (!selectedTable || kind === 'crud') return null;
  return [
    'tables:',
    `  ${selectedTable}:`,
    `    kind: ${kind}`,
    '',
  ].join('\n');
}

// ---------------------------------------------------------------- command
function currentApp() {
  const name = $('appSelect').value;
  return settings.apps.find((a) => a.name === name) || null;
}

function buildCommand() {
  const app = currentApp();
  const table = $('tableSelect').value;
  const kind = $('kindSelect').value;
  const cliDir = expandHome(settings.cliDir);
  const workDir = expandHome(settings.workDir);
  const parts = [
    `cd ${shellQuote(cliDir)}`,
    '&&',
    'node dist/index.js',
    `-i ${shellQuote(`${workDir}/schema.ddl`)}`,
    `-o ${shellQuote(`${workDir}/schema.json`)}`,
  ];
  if (app) {
    parts.push(`--rails-path ${shellQuote(app.railsPath)}`);
    parts.push(`--react-path ${shellQuote(app.reactPath)}`);
  }
  if (buildDefinition(table, kind)) {
    parts.push(`--definition ${shellQuote(`${workDir}/definition.yml`)}`);
  } else if (kind !== 'crud') {
    parts.push(`--kind ${kind}`);
  }
  parts.push('--execute');
  return parts.join(' ');
}

function renderCommand() {
  $('commandPreview').textContent = settings.distro
    ? `wsl.exe -d ${settings.distro} -- bash -lc "${buildCommand()}"`
    : '（接続設定でディストリビューションを指定してください）';
}

// -------------------------------------------------------------------- run
async function runWsl(bashCommand) {
  const args = `-d ${settings.distro} -- bash -lc ${JSON.stringify(bashCommand)}`;
  return call('runProcess', { fileName: 'wsl.exe', arguments: args });
}

async function probeHome() {
  const result = await runWsl('whoami; echo $HOME');
  const lines = (result.stdout || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const home = lines.find((l) => l.startsWith('/'));
  if (!home) throw new Error('WSL のホームディレクトリを取得できませんでした');
  wslHome = home;
  return home;
}

async function checkConnection() {
  $('connResult').textContent = '確認中...';
  try {
    if (!settings.distro) throw new Error('ディストリビューションを指定してください');
    const home = await probeHome();
    const cliDir = expandHome(settings.cliDir);
    const result = await runWsl(`test -f ${shellQuote(`${cliDir}/dist/index.js`)} && echo CLI_OK || echo CLI_MISSING`);
    const ok = (result.stdout || '').includes('CLI_OK');
    $('connResult').textContent = ok
      ? `接続 OK（home: ${home}、CLI あり）`
      : `WSL には接続できましたが、CLI が見つかりません: ${cliDir}/dist/index.js`;
  } catch (err) {
    $('connResult').textContent = `接続失敗: ${err.message}`;
  }
  renderCommand();
}

async function runGeneration() {
  const app = currentApp();
  const table = $('tableSelect').value;
  const kind = $('kindSelect').value;
  $('runState').textContent = '実行中...';
  $('output').textContent = '';
  try {
    if (!settings.distro) throw new Error('ディストリビューションを指定してください');
    if (!app) throw new Error('生成先アプリを追加・選択してください');
    if (!schema) throw new Error('スキーマが取得できていません');
    if (!wslHome) await probeHome();

    const workDir = expandHome(settings.workDir);
    await runWsl(`mkdir -p ${shellQuote(workDir)}`);

    const ddl = buildDdl(schema);
    await call('writeTextFile', { path: uncPath(`${workDir}/schema.ddl`), content: ddl });

    const definition = buildDefinition(table, kind);
    if (definition) {
      await call('writeTextFile', { path: uncPath(`${workDir}/definition.yml`), content: definition });
    }

    const result = await runWsl(buildCommand());
    const commands = await call('readTextFile', { path: uncPath(`${workDir}/schema.rails-commands.txt`) })
      .catch(() => null);

    $('output').textContent =
      `exit code: ${result.exitCode}\n--- stdout ---\n${result.stdout || ''}\n--- stderr ---\n${result.stderr || ''}` +
      (commands ? `\n--- 対象プロジェクトの Rails コンテナで実行するコマンド ---\n${commands.content}` : '');
    $('runState').textContent = result.exitCode === 0 ? '完了' : '失敗しました';
    await call('notify', { message: `WebSmith 生成が終わりました（exit code: ${result.exitCode}）` });
  } catch (err) {
    $('runState').textContent = '失敗しました';
    $('output').textContent = `エラー: ${err.message}`;
  }
}

// --------------------------------------------------------------------- UI
function renderApps() {
  const wrap = $('apps');
  wrap.innerHTML = '';
  settings.apps.forEach((app, idx) => {
    const div = document.createElement('div');
    div.className = 'app-item';
    div.textContent = `${app.name} — Rails: ${app.railsPath} / React: ${app.reactPath} `;
    const btn = document.createElement('button');
    btn.className = 'secondary';
    btn.textContent = '削除';
    btn.onclick = async () => {
      settings.apps.splice(idx, 1);
      await saveSettings();
    };
    div.appendChild(btn);
    wrap.appendChild(div);
  });
  const select = $('appSelect');
  select.innerHTML = '';
  settings.apps.forEach((app) => {
    const opt = document.createElement('option');
    opt.value = app.name;
    opt.textContent = app.name;
    select.appendChild(opt);
  });
  renderCommand();
}

function renderTables() {
  const select = $('tableSelect');
  select.innerHTML = '';
  for (const table of (schema && schema.tables) || []) {
    const opt = document.createElement('option');
    opt.value = table.name;
    opt.textContent = table.comment ? `${table.name}（${table.comment}）` : table.name;
    select.appendChild(opt);
  }
  renderCommand();
}

async function loadSchema() {
  schema = await call('getSchema');
  renderTables();
}

async function init() {
  try {
    const saved = await call('storageGet', { key: 'settings' });
    if (saved) settings = { ...DEFAULT_SETTINGS, ...saved };
  } catch { /* first run */ }
  $('distro').value = settings.distro;
  $('cliDir').value = settings.cliDir;
  $('workDir').value = settings.workDir;
  renderApps();

  for (const id of ['distro', 'cliDir', 'workDir']) {
    $(id).addEventListener('change', saveSettings);
  }
  $('appSelect').addEventListener('change', renderCommand);
  $('tableSelect').addEventListener('change', renderCommand);
  $('kindSelect').addEventListener('change', renderCommand);
  $('checkConn').addEventListener('click', checkConnection);
  $('run').addEventListener('click', runGeneration);
  $('reloadSchema').addEventListener('click', () => loadSchema().catch((e) => { $('output').textContent = `スキーマ取得エラー: ${e.message}`; }));
  $('addApp').addEventListener('click', async () => {
    const name = $('appName').value.trim();
    const railsPath = $('appRails').value.trim();
    const reactPath = $('appReact').value.trim();
    if (!name || !railsPath || !reactPath) return;
    settings.apps.push({ name, railsPath, reactPath });
    $('appName').value = $('appRails').value = $('appReact').value = '';
    await saveSettings();
  });

  await loadSchema().catch(() => { schema = { tables: [] }; renderTables(); });
}

document.addEventListener('DOMContentLoaded', init);
