let keys = [];
let busy = false;
let filterText = '';
let draftValidation = null;
let manualProbeRequired = false;
let editModelListing = null;
let editingId = null;
let codexInfo = null;
let draftTestRunning = false;
let draftTestSeq = 0;
let draftTestActive = 0;
let editTestRunning = false;
let editTestSeq = 0;
let editTestActive = 0;

const tauriInvoke = window.__TAURI__?.core?.invoke || window.__TAURI__?.invoke;
if (!window.keydock && typeof tauriInvoke === 'function') {
  window.keydock = {
    appVersion: () => tauriInvoke('app_version'),
    checkForUpdate: () => tauriInvoke('check_for_update'),
    openUpdatePage: (tag, page) => tauriInvoke('open_update_page', { tag, page }),
    listKeys: () => tauriInvoke('list_keys'),
    testDraftKey: ({ id, baseUrl, apiKey, model }) => tauriInvoke('test_draft_key', { id, baseUrl, apiKey, model }),
    fetchKeyModels: ({ id, baseUrl, apiKey }) => tauriInvoke('fetch_key_models', { id, baseUrl, apiKey }),
    addKey: ({ label, baseUrl, apiKey, model, validation }) => tauriInvoke('add_key', {
      label,
      baseUrl,
      apiKey,
      model,
      validation
    }),
    updateName: ({ id, label }) => tauriInvoke('update_name', { id, label }),
    exportKeys: () => tauriInvoke('export_keys'),
    importKeys: ({ content }) => tauriInvoke('import_keys', { content }),
    updateMetadata: ({ id, label, baseUrl, model, apiKey, modelListing }) => tauriInvoke('update_metadata', {
      id,
      label,
      baseUrl,
      model,
      apiKey,
      modelListing
    }),
    deleteKey: ({ id }) => tauriInvoke('delete_key', { id }),
    validateKey: ({ id }) => tauriInvoke('validate_key_cmd', { id }),
    validateKeyClient: ({ id, client }) => tauriInvoke('validate_key_client_cmd', { id, client }),
    validateAllKeyClients: () => tauriInvoke('validate_all_key_clients_cmd'),
    switchKey: ({ id }) => tauriInvoke('switch_key', { id }),
    switchKeyClient: ({ id, client }) => tauriInvoke('switch_key_client', { id, client }),
    diagnostics: () => tauriInvoke('diagnostics')
  };
}

const STORAGE_LANGUAGE_KEY = 'keydock.language';
const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const SUPPORTED_LANGUAGES = ['en', 'zh', 'ja'];
const CLIENT_OPTIONS = [
  { id: 'codex', label: 'Codex', icon: './assets/clients/codex.png' },
  { id: 'openclaw', label: 'OpenClaw', icon: './assets/clients/openclaw.png' },
  { id: 'hermes', label: 'Hermes', icon: './assets/clients/hermes.png' }
];
const STARTUP_CLIENT_IDS = new Set(['codex']);

const clientFilters = new Set();
const selectedClients = new Map();
const startupClientChecks = new Map();
const startupProbeKeys = new Set();
const manualClientChecks = new Set();
let startupAutoCheckRunning = false;

const translations = {
  en: {
    checkUpdates: 'Check for updates',
    updateChecking: 'Checking for updates…',
    updateCurrent: 'You’re up to date ({version}).',
    updateFailed: 'Couldn’t check for updates. Click the version to try again.',
    updateAvailable: 'Update available',
    updatePrompt: 'Upgrade from {current} to {latest}?',
    updateChanges: 'Changes since your version',
    updateLogFailed: 'Couldn’t load the commit log.',
    updateLogEmpty: 'No new commits in this comparison.',
    updateLogPartial: 'Showing {shown} of {total} commits.',
    viewDiff: 'View full comparison',
    downloadUpdate: 'Go to download',
    updateLater: 'Later',
    updateOpenError: 'Couldn’t open the browser. Please try again.',
    appSubtitle: 'for Codex',
    addApiKey: 'Add API key',
    importKeys: 'Import',
    exportKeys: 'Export',
    exportEmpty: 'No keys to export.',
    exportDone: 'Exported {count} key(s) to {path}',
    exportCancelled: 'Export cancelled.',
    exportFailed: 'Export failed: {message}',
    importDone: 'Imported {added} key(s), skipped {skipped}.',
    importFailed: 'Import failed: {message}',
    noKeys: 'No keys yet.',
    emptyTitle: 'Add your first key',
    emptyHint: 'No saved keys were found. Add one to start switching quickly.',
    activeBadge: 'ACTIVE',
    configuredBadge: 'CONFIGURED',
    networkVerifiedBadge: 'NETWORK VERIFIED',
    networkUnverifiedBadge: 'NETWORK UNVERIFIED',
    modelsBadge: '{count} models',
    currentActive: 'Current key',
    allKeys: 'All keys',
    filterByClient: 'Filter keys by supported client',
    noActiveTitle: 'No Codex key configured',
    language: 'Language',
    searchKeys: 'Search keys',
    searchPlaceholder: 'Search name, URL, model',
    languageAuto: 'Auto',
    languageEnglish: 'English',
    languageChinese: '中文',
    languageJapanese: '日本語',
    name: 'Name',
    baseUrl: 'Base URL',
    apiKey: 'API key',
    maskedKey: 'Masked key',
    model: 'Model',
    models: 'Models',
    supportedClients: 'Supported clients',
    status: 'Status',
    lastChecked: 'Last checked',
    save: 'Save',
    editKey: 'Edit key',
    switchAction: 'Switch',
    check: 'Check',
    edit: 'Edit',
    delete: 'Delete',
    cancel: 'Cancel',
    add: 'Add',
    test: 'Test',
    never: 'Never',
    unavailable: 'Unavailable',
    available: 'Available',
    activeInCodex: 'Active in Codex',
    activeInCodexApp: 'In use · Codex app running',
    activeInCodexCli: 'In use · Codex CLI running',
    activeInCodexBoth: 'In use · Codex app + CLI running',
    activeInCodexConfig: 'In use · written to config',
    activeClientsRunning: 'In use · {clients} running',
    activeClientsConfig: 'In use · {clients} configured',
    configuredInCodexUnverified: 'Configured in Codex · network not verified',
    activeNetworkUnverified: 'In use · network not verified',
    notChecked: 'Not checked',
    notNetworkVerified: 'Network not verified',
    noModels: 'No models reported yet',
    noMatchingModels: 'No matching models. You can type a model name manually.',
    keyWillBeChecked: 'Load the model list, then choose a model. Check client support from the saved key’s card.',
    footerMessage: 'Terminal Codex sessions must be reopened after switching.',
    checkingBeforeSave: 'Saving key...',
    testingDraft: 'Testing the selected model...',
    fetchModels: 'Fetch models',
    fetchingModels: 'Fetching models and checking key...',
    modelsFetched: 'Key accepted by the models endpoint. Loaded {count} models.',
    modelListingEmpty: 'Key accepted by the models endpoint, but no models were returned. You can enter a model manually.',
    fetchModelsFailed: 'Could not load the model list. Check the Base URL and try again.',
    catalogDenied: 'Access denied (HTTP {code}). Check the key and its model-list permissions.',
    catalogMissing: 'Model list unavailable. Enter a model name and test it directly.',
    modelUnavailable: 'This account cannot use {model}. Select another model and test again.',
    modelProbeFailed: 'Model test failed. Check the model name and try again.',
    fetchModelsNote: 'Fetch models to check the key and load the platform\'s model list. Use Check on the key card to test client inference.',
    modelRequiredManual: 'Enter a model name before adding this key.',
    savedValidated: 'Key saved.',
    savingDetails: 'Saving details...',
    detailsSaved: 'Details saved.',
    checkingKey: 'Checking key...',
    checkingClient: 'Checking {client} support...',
    startupCheckingClients: 'Checking {keys} keys across {clients} clients...',
    startupCheckingProgress: 'Checking · {done}/{total}',
    startupCheckDone: 'Startup check complete: {keys} key(s), {checks} client checks.',
    startupCheckDoneSkipped: 'Startup check complete: {keys} key(s), {checks} client checks, {skipped} skipped.',
    startupCheckFailed: 'Startup check failed: {message}',
    checkSelectedClientTitle: 'Check selected client support',
    keyValid: 'Key is valid.',
    clientValid: '{client} is supported.',
    actionFailed: 'Action failed.',
    switching: 'Switching Codex key and writing config...',
    switchingClient: 'Switching {client} configuration...',
    switchClientTitle: 'Switch this key into {client}',
    selectClientTitle: 'Select {client} for switch/check',
    clientChecking: 'Checking',
    clientSupported: 'Supported',
    clientUnsupported: 'Not supported',
    clientNotChecked: 'Not checked yet',
    switchedOk: 'Switched. Codex config updated and Desktop restarted.',
    switchedManual: 'Switched. Codex config updated — restart Codex to apply.',
    deleteConfirm: 'Delete this key from Keydock?',
    deletingKey: 'Deleting key...',
    keyDeleted: 'Key deleted.',
    missingName: 'Name is required.',
    missingBaseUrl: 'Base URL is required.',
    missingApiKey: 'API key is required.',
    codexConfigured: 'Codex config: {maskedKey} · {baseUrl} · {model}',
    codexNeedsSetup: 'No configured Codex key found. Add an API key to start.',
    currentConfiguredKey: 'Current Codex key: {maskedKey}',
    noBridge: 'Desktop bridge is unavailable. Launch the built app, not the browser preview.',
    modelPlaceholder: 'Test to load models',
    modelInputPlaceholder: 'Select or type a model name',
    showKey: 'Show key',
    hideKey: 'Hide key',
    copyBaseUrl: 'Copy Base URL',
    copyMaskedKey: 'Copy masked key',
    copied: 'Copied.',
    noMatches: 'No matching keys.',
    switchedRestarted: 'Switched. Config updated and the Codex client was restarted.',
    switchedNoClient: 'Switched. Codex config updated.',
    switchedClientRestarted: 'Switched. {client} config updated and service restarted.',
    switchedClientNoRestart: 'Switched. {client} config updated.',
    cliReminder: 'Codex CLI sessions only take effect after you exit and reopen the terminal.',
    editKeyPlaceholder: 'Leave blank to keep the current key',
    confirmTitle: 'Please confirm',
    detailTitle: 'Check details',
    detailForClient: '{client} details',
    close: 'Close',
    cannotDeleteActive: 'The key in use cannot be deleted. Switch to another key first.'
  },
  zh: {
    checkUpdates: '检查更新',
    updateChecking: '正在检查更新…',
    updateCurrent: '当前已是最新版本（{version}）。',
    updateFailed: '暂时无法检查更新，点击版本号可重试。',
    updateAvailable: '发现新版本',
    updatePrompt: '要从 {current} 升级到 {latest} 吗？',
    updateChanges: '自当前版本以来的更新',
    updateLogFailed: '暂时无法加载提交日志。',
    updateLogEmpty: '两个版本之间没有新增提交。',
    updateLogPartial: '已显示 {shown} 条，共 {total} 条提交。',
    viewDiff: '查看完整版本差异',
    downloadUpdate: '前往下载',
    updateLater: '稍后',
    updateOpenError: '无法打开浏览器，请重试。',
    appSubtitle: 'for Codex',
    addApiKey: '添加 Key',
    importKeys: '导入',
    exportKeys: '导出',
    exportEmpty: '没有可导出的 Key。',
    exportDone: '已导出 {count} 个 Key 到 {path}',
    exportCancelled: '已取消导出。',
    exportFailed: '导出失败：{message}',
    importDone: '已导入 {added} 个，跳过 {skipped} 个。',
    importFailed: '导入失败：{message}',
    noKeys: '还没有 Key。',
    emptyTitle: '添加第一个 Key',
    emptyHint: '当前没有已保存的 Key，先添加一个，后面切换会轻松很多。',
    activeBadge: '当前',
    configuredBadge: '已配置',
    networkVerifiedBadge: '网络已验证',
    networkUnverifiedBadge: '网络未验证',
    modelsBadge: '{count} 个模型',
    currentActive: '当前生效',
    allKeys: '所有 Key',
    filterByClient: '按支持的客户端过滤 Key',
    noActiveTitle: '尚未配置 Codex Key',
    language: '语言',
    searchKeys: '搜索 Key',
    searchPlaceholder: '搜索名称、URL、模型',
    languageAuto: '自动',
    languageEnglish: 'English',
    languageChinese: '中文',
    languageJapanese: '日本語',
    name: '名称',
    baseUrl: 'Base URL',
    apiKey: 'API Key',
    maskedKey: '隐藏后的 Key',
    model: '模型',
    models: '模型',
    supportedClients: '支持的客户端',
    status: '状态',
    lastChecked: '上次检查',
    save: '保存',
    editKey: '编辑 Key',
    switchAction: '切换',
    check: '检测',
    edit: '编辑',
    delete: '删除',
    cancel: '取消',
    add: '添加',
    test: '测试',
    never: '从未',
    unavailable: '不可用',
    available: '可用',
    activeInCodex: 'Codex 当前使用',
    activeInCodexApp: '使用中 · Codex 应用运行中',
    activeInCodexCli: '使用中 · Codex CLI 运行中',
    activeInCodexBoth: '使用中 · Codex 应用 + CLI 运行中',
    activeInCodexConfig: '使用中 · 已写入配置',
    activeClientsRunning: '使用中 · {clients} 运行中',
    activeClientsConfig: '使用中 · 已写入 {clients} 配置',
    configuredInCodexUnverified: '已配置到 Codex · 网络未验证',
    activeNetworkUnverified: '使用中 · 网络未验证',
    notChecked: '未检测',
    notNetworkVerified: '网络未验证',
    noModels: '还没有返回模型',
    noMatchingModels: '没有匹配的模型，可手动输入模型名。',
    keyWillBeChecked: '获取模型列表后选择模型。保存后，可在 Key 卡片上检测各客户端能否调用该模型。',
    footerMessage: '切换后需要重新打开终端里的 Codex 会话。',
    checkingBeforeSave: '正在保存 Key...',
    testingDraft: '正在测试 Key...',
    fetchModels: '获取模型',
    fetchingModels: '正在获取模型并校验 Key...',
    modelsFetched: 'Key 已通过模型接口校验，获取到 {count} 个模型。',
    modelListingEmpty: 'Key 已通过模型接口校验，但平台未返回模型，可手动输入模型名。',
    fetchModelsFailed: '获取模型列表失败，请检查 Base URL 后重试。',
    catalogDenied: '模型接口拒绝访问（HTTP {code}）。请检查 Key 和模型列表访问权限。',
    catalogMissing: '此地址未提供模型列表。请手动输入模型名称，然后点击“测试”。',
    modelUnavailable: '当前账号无法调用 {model}。请选择其他模型后重新检测。',
    modelProbeFailed: '模型调用失败。请检查模型名称和该 Key 的模型权限后重试。',
    fetchModelsNote: '获取模型可校验 Key 并读取平台模型列表；实际调用状态请使用卡片上的“检测”。',
    modelRequiredManual: '添加前请填写模型名称。',
    savedValidated: 'Key 已保存。',
    savingDetails: '正在保存信息...',
    detailsSaved: '信息已保存。',
    checkingKey: '正在检查 Key...',
    checkingClient: '正在检测 {client} 支持...',
    startupCheckingClients: '正在启动检测：{keys} 个 Key × {clients} 个客户端...',
    startupCheckingProgress: '检测中 · {done}/{total}',
    startupCheckDone: '启动检测完成：{keys} 个 Key，{checks} 次客户端检测。',
    startupCheckDoneSkipped: '启动检测完成：{keys} 个 Key，{checks} 次客户端检测，跳过 {skipped} 个。',
    startupCheckFailed: '启动检测失败：{message}',
    checkSelectedClientTitle: '检测所选客户端支持',
    keyValid: 'Key 可用。',
    clientValid: '{client} 可用。',
    actionFailed: '操作失败。',
    switching: '正在切换 Codex Key 并写入配置...',
    switchingClient: '正在切换 {client} 配置...',
    switchClientTitle: '将这个 Key 切换到 {client}',
    selectClientTitle: '选择 {client} 作为切换/检测目标',
    clientChecking: '检测中',
    clientSupported: '已支持',
    clientUnsupported: '不支持',
    clientNotChecked: '尚未检测',
    switchedOk: '已切换，Codex 配置已更新并重启了 Desktop。',
    switchedManual: '已切换，Codex 配置已更新——请手动重启 Codex 生效。',
    deleteConfirm: '确定要从 Keydock 删除这个 Key 吗？',
    deletingKey: '正在删除 Key...',
    keyDeleted: 'Key 已删除。',
    missingName: '名称为必填项。',
    missingBaseUrl: 'Base URL 为必填项。',
    missingApiKey: 'API Key 为必填项。',
    codexConfigured: 'Codex 配置：{maskedKey} · {baseUrl} · {model}',
    codexNeedsSetup: '没有找到已配置的 Codex Key，请添加 API Key 开始使用。',
    currentConfiguredKey: '当前 Codex Key：{maskedKey}',
    noBridge: '桌面桥接不可用。请启动你构建出的 app，而不是浏览器预览页。',
    modelPlaceholder: '测试后加载模型',
    modelInputPlaceholder: '选择或手动输入模型名',
    showKey: '显示明文',
    hideKey: '隐藏',
    copyBaseUrl: '复制 Base URL',
    copyMaskedKey: '复制隐藏后的 Key',
    copied: '已复制。',
    noMatches: '没有匹配的 Key。',
    switchedRestarted: '已切换，配置已更新并重启了 Codex 客户端。',
    switchedNoClient: '已切换，Codex 配置已更新。',
    switchedClientRestarted: '已切换，{client} 配置已更新并重启了服务。',
    switchedClientNoRestart: '已切换，{client} 配置已更新。',
    cliReminder: 'Codex CLI 需退出当前终端会话后重新进入才生效。',
    editKeyPlaceholder: '留空则保持当前 Key',
    confirmTitle: '请确认',
    detailTitle: '检测详情',
    detailForClient: '{client} 详情',
    close: '关闭',
    cannotDeleteActive: '当前使用的 Key 不能删除，请先切换到其它 Key。'
  },
  ja: {
    checkUpdates: '更新を確認',
    updateChecking: '更新を確認中…',
    updateCurrent: '最新バージョン（{version}）です。',
    updateFailed: '更新を確認できませんでした。バージョンをクリックして再試行してください。',
    updateAvailable: '新しいバージョンがあります',
    updatePrompt: '{current} から {latest} に更新しますか？',
    updateChanges: '現在のバージョンからの変更',
    updateLogFailed: 'コミット履歴を読み込めませんでした。',
    updateLogEmpty: 'このバージョン間に新しいコミットはありません。',
    updateLogPartial: '全 {total} 件のコミットのうち {shown} 件を表示しています。',
    viewDiff: '差分をすべて表示',
    downloadUpdate: 'ダウンロードページへ',
    updateLater: 'あとで',
    updateOpenError: 'ブラウザーを開けませんでした。もう一度お試しください。',
    appSubtitle: 'for Codex',
    addApiKey: 'APIキーを追加',
    importKeys: 'インポート',
    exportKeys: 'エクスポート',
    exportEmpty: 'エクスポートする Key がありません。',
    exportDone: '{count} 件を {path} にエクスポートしました。',
    exportCancelled: 'エクスポートをキャンセルしました。',
    exportFailed: 'エクスポート失敗：{message}',
    importDone: '{added} 件をインポート、{skipped} 件をスキップしました。',
    importFailed: 'インポート失敗：{message}',
    noKeys: 'キーはまだありません。',
    emptyTitle: '最初のキーを追加',
    emptyHint: '保存済みキーがありません。まず 1 つ追加すると切り替えが楽になります。',
    activeBadge: '使用中',
    configuredBadge: '設定済み',
    networkVerifiedBadge: 'ネットワーク確認済み',
    networkUnverifiedBadge: 'ネットワーク未確認',
    modelsBadge: '{count} 個のモデル',
    currentActive: '現在のキー',
    allKeys: 'すべてのキー',
    filterByClient: '対応クライアントでキーを絞り込み',
    noActiveTitle: 'Codex キーが未設定です',
    language: '言語',
    searchKeys: 'キーを検索',
    searchPlaceholder: '名前、URL、モデルを検索',
    languageAuto: '自動',
    languageEnglish: 'English',
    languageChinese: '中文',
    languageJapanese: '日本語',
    name: '名前',
    baseUrl: 'Base URL',
    apiKey: 'APIキー',
    maskedKey: 'マスク済みキー',
    model: 'モデル',
    models: 'モデル',
    supportedClients: '対応クライアント',
    status: '状態',
    lastChecked: '最終確認',
    save: '保存',
    editKey: 'キーを編集',
    switchAction: '切替',
    check: '確認',
    edit: '編集',
    delete: '削除',
    cancel: 'キャンセル',
    add: '追加',
    test: 'テスト',
    never: '未実行',
    unavailable: '利用不可',
    available: '利用可能',
    activeInCodex: 'Codex で使用中',
    activeInCodexApp: '使用中 · Codex アプリ起動中',
    activeInCodexCli: '使用中 · Codex CLI 実行中',
    activeInCodexBoth: '使用中 · Codex アプリ + CLI 実行中',
    activeInCodexConfig: '使用中 · 設定に書き込み済み',
    activeClientsRunning: '使用中 · {clients} 実行中',
    activeClientsConfig: '使用中 · {clients} 設定済み',
    configuredInCodexUnverified: 'Codex に設定済み · ネットワーク未確認',
    activeNetworkUnverified: '使用中 · ネットワーク未確認',
    notChecked: '未確認',
    notNetworkVerified: 'ネットワーク未確認',
    noModels: 'モデルはまだ取得されていません',
    noMatchingModels: '一致するモデルがありません。モデル名を手動で入力できます。',
    keyWillBeChecked: 'モデル一覧を取得してモデルを選択します。保存後、キーカードで各クライアントの対応を確認できます。',
    footerMessage: '切替後、ターミナルの Codex セッションは開き直してください。',
    checkingBeforeSave: 'キーを保存しています...',
    testingDraft: 'キーをテストしています...',
    fetchModels: 'モデルを取得',
    fetchingModels: 'モデルを取得してキーを確認しています...',
    modelsFetched: 'モデル API でキーを確認しました。{count} 個のモデルを取得しました。',
    modelListingEmpty: 'モデル API でキーを確認しましたが、モデルは返されませんでした。モデル名を手動入力できます。',
    fetchModelsFailed: 'モデル一覧を取得できませんでした。Base URL を確認してください。',
    catalogDenied: 'アクセスが拒否されました（HTTP {code}）。キーと一覧のアクセス権を確認してください。',
    catalogMissing: 'モデル一覧を取得できません。モデル名を入力してテストしてください。',
    modelUnavailable: 'このアカウントで {model} は利用できません。別のモデルを選んでテストしてください。',
    modelProbeFailed: 'モデルのテストに失敗しました。モデル名と利用権限を確認してください。',
    fetchModelsNote: 'モデルを取得してキーとモデル一覧を確認します。実際の推論はキーカードの「確認」でテストしてください。',
    modelRequiredManual: '追加する前にモデル名を入力してください。',
    savedValidated: 'キーを保存しました。',
    savingDetails: '詳細を保存しています...',
    detailsSaved: '詳細を保存しました。',
    checkingKey: 'キーを確認しています...',
    checkingClient: '{client} 対応を確認しています...',
    startupCheckingClients: '起動時チェック中: {keys} 個のキー × {clients} クライアント...',
    startupCheckingProgress: '確認中 · {done}/{total}',
    startupCheckDone: '起動時チェック完了: {keys} 件、{checks} 回のクライアントチェック。',
    startupCheckDoneSkipped: '起動時チェック完了: {keys} 件、{checks} 回、{skipped} 件をスキップ。',
    startupCheckFailed: '起動時チェック失敗: {message}',
    checkSelectedClientTitle: '選択したクライアント対応を確認',
    keyValid: 'キーは利用可能です。',
    clientValid: '{client} は対応しています。',
    actionFailed: '操作に失敗しました。',
    switching: 'Codex キーを切り替えて設定を書き込んでいます...',
    switchingClient: '{client} の設定を切り替えています...',
    switchClientTitle: 'このキーを {client} に切り替え',
    selectClientTitle: '切替/確認対象に {client} を選択',
    clientChecking: '確認中',
    clientSupported: '対応済み',
    clientUnsupported: '未対応',
    clientNotChecked: '未確認',
    switchedOk: '切替しました。Codex 設定を更新し、Desktop を再起動しました。',
    switchedManual: '切替しました。Codex 設定を更新しました——反映には Codex を再起動してください。',
    deleteConfirm: 'このキーを Keydock から削除しますか？',
    deletingKey: 'キーを削除しています...',
    keyDeleted: 'キーを削除しました。',
    missingName: '名前は必須です。',
    missingBaseUrl: 'Base URL は必須です。',
    missingApiKey: 'APIキーは必須です。',
    codexConfigured: 'Codex 設定: {maskedKey} · {baseUrl} · {model}',
    codexNeedsSetup: '設定済みの Codex キーが見つかりません。API キーを追加してください。',
    currentConfiguredKey: '現在の Codex キー: {maskedKey}',
    noBridge: 'デスクトップブリッジが使えません。ブラウザプレビューではなく、ビルドした app を起動してください。',
    modelPlaceholder: 'テスト後にモデルを読み込み',
    modelInputPlaceholder: 'モデルを選択または入力',
    showKey: 'キーを表示',
    hideKey: 'キーを隠す',
    copyBaseUrl: 'Base URLをコピー',
    copyMaskedKey: 'マスク済みキーをコピー',
    copied: 'コピーしました。',
    noMatches: '一致するキーはありません。',
    switchedRestarted: '切替しました。設定を更新し、Codex クライアントを再起動しました。',
    switchedNoClient: '切替しました。Codex 設定を更新しました。',
    switchedClientRestarted: '切替しました。{client} 設定を更新し、サービスを再起動しました。',
    switchedClientNoRestart: '切替しました。{client} 設定を更新しました。',
    cliReminder: 'Codex CLI はターミナルのセッションを終了して開き直すと反映されます。',
    editKeyPlaceholder: '空欄なら現在のキーを保持します',
    confirmTitle: '確認してください',
    detailTitle: 'チェック詳細',
    detailForClient: '{client} の詳細',
    close: '閉じる',
    cannotDeleteActive: '使用中のキーは削除できません。先に別のキーへ切り替えてください。'
  }
};

const $ = (id) => document.getElementById(id);

function systemLanguage() {
  const language = navigator.language || navigator.userLanguage || 'en';
  if (language.toLowerCase().startsWith('zh')) return 'zh';
  if (language.toLowerCase().startsWith('ja')) return 'ja';
  return 'en';
}

function languageMode() {
  return localStorage.getItem(STORAGE_LANGUAGE_KEY) || 'auto';
}

function currentLanguage() {
  const saved = languageMode();
  return SUPPORTED_LANGUAGES.includes(saved) ? saved : systemLanguage();
}

function t(key, values = {}) {
  const dictionary = translations[currentLanguage()] || translations.en;
  const template = dictionary[key] || translations.en[key] || key;
  return template.replace(/\{(\w+)\}/g, (_match, name) => values[name] ?? '');
}

function errorText(error, fallbackKey = 'actionFailed') {
  if (typeof error === 'string') return error.trim() || t(fallbackKey);
  if (error?.message) return String(error.message).trim() || t(fallbackKey);
  if (error && typeof error === 'object') {
    try {
      const serialized = JSON.stringify(error);
      if (serialized && serialized !== '{}') return serialized;
    } catch (_ignored) {
      // Fall through to the localized fallback.
    }
  }
  return t(fallbackKey);
}

function formatDate(value) {
  if (!value) return t('never');
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(currentLanguage());
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function normalizeClientIds(values, fallback = []) {
  const allowed = new Set(CLIENT_OPTIONS.map((option) => option.id));
  const seen = new Set();
  const source = Array.isArray(values) ? values : fallback;
  const normalized = [];
  for (const value of source) {
    const id = String(value || '').trim().toLowerCase();
    if (!allowed.has(id) || seen.has(id)) continue;
    seen.add(id);
    normalized.push(id);
  }
  return normalized;
}

function clientOption(id) {
  return CLIENT_OPTIONS.find((option) => option.id === id) || null;
}

function supportedClientIdsForKey(key) {
  return normalizeClientIds(key?.supportedClients);
}

function clientIdsForKey(key) {
  return supportedClientIdsForKey(key);
}

function activeClientIdsForKey(key) {
  return normalizeClientIds(key?.activeClients);
}

function runningClientIdsForKey(key) {
  return normalizeClientIds(key?.runningClients);
}

function clientLabels(ids) {
  return normalizeClientIds(ids)
    .map((id) => clientOption(id)?.label || id)
    .join(' / ');
}

function clientMessagesForKey(key) {
  if (!key?.clientMessages || typeof key.clientMessages !== 'object') return {};
  return key.clientMessages;
}

function clientProbeIdsForKey(key) {
  return Array.isArray(key?.clientSupportProbes) ? key.clientSupportProbes.filter(Boolean) : [];
}

function wasClientChecked(key, client) {
  const selected = normalizeClientIds([client])[0];
  if (!selected) return false;
  if (isClientVerified(key, selected)) return true;
  const messages = clientMessagesForKey(key);
  if (typeof messages[selected] === 'string' && messages[selected].trim()) return true;
  return clientProbeIdsForKey(key).some((probe) => String(probe).startsWith(`${selected}:`));
}

function clientDetailMessage(key, client) {
  const selected = normalizeClientIds([client])[0];
  const messages = clientMessagesForKey(key);
  if (selected && typeof messages[selected] === 'string' && messages[selected].trim()) {
    return messages[selected].trim();
  }
  if (selected && !wasClientChecked(key, selected)) return '';
  return (key?.validationMessage || '').trim();
}

function selectedClientForKey(key) {
  const explicit = normalizeClientIds([selectedClients.get(key?.id)])[0];
  if (explicit) return explicit;
  const active = activeClientIdsForKey(key)[0];
  if (active) return active;
  const supported = supportedClientIdsForKey(key)[0];
  if (supported) return supported;
  return CLIENT_OPTIONS[0].id;
}

function setSelectedClientForKey(id, client) {
  const normalized = normalizeClientIds([client])[0];
  if (!id || !normalized) return;
  selectedClients.set(id, normalized);
  render();
}

function pruneSelectedClients() {
  const ids = new Set(keys.map((key) => key.id));
  for (const id of selectedClients.keys()) {
    if (!ids.has(id)) selectedClients.delete(id);
  }
  for (const id of startupClientChecks.keys()) {
    if (!ids.has(id)) startupClientChecks.delete(id);
  }
}

function queueStartupChecksForKeys(list) {
  startupClientChecks.clear();
  for (const key of list) {
    const clients = startupClientsForKey(key);
    if (clients.length === 0) continue;
    const checks = new Map();
    for (const option of clients) checks.set(option.id, 'queued');
    startupClientChecks.set(key.id, checks);
  }
}

function startupClientOptions() {
  return CLIENT_OPTIONS.filter((option) => STARTUP_CLIENT_IDS.has(option.id));
}

function startupClientsForKey(key) {
  return startupClientOptions().filter((option) => !wasClientChecked(key, option.id));
}

function setStartupCheckState(keyId, client, state) {
  const checks = startupClientChecks.get(keyId);
  if (!checks || !checks.has(client)) return;
  checks.set(client, state);
}

function startupProbeKey(keyId, client) {
  return `${keyId || ''}:${client || ''}`;
}

function clientCheckKey(keyId, client) {
  return `${keyId || ''}:${client || ''}`;
}

function startupCheckState(key, client) {
  return startupClientChecks.get(key?.id)?.get(client) || '';
}

function startupCheckProgress(key) {
  const checks = startupClientChecks.get(key?.id);
  if (!checks) return { total: 0, done: 0, running: false };
  const states = Array.from(checks.values());
  const total = states.length;
  const done = states.filter((state) => state === 'done').length;
  return { total, done, running: total > 0 && done < total };
}

function isStartupClientChecking(key, client) {
  const state = startupCheckState(key, client);
  return state === 'queued' || state === 'checking';
}

function isManualClientChecking(key, client) {
  return manualClientChecks.has(clientCheckKey(key?.id, client));
}

function isClientChecking(key, client) {
  return isStartupClientChecking(key, client) || isManualClientChecking(key, client);
}

function hasStartupChecksRunning(key) {
  return startupCheckProgress(key).running;
}

function renderClientIcons(key, { interactive = true } = {}) {
  const supportedIds = new Set(supportedClientIdsForKey(key));
  const selectedIds = new Set(activeClientIdsForKey(key));
  const selectedClient = selectedClientForKey(key);
  const icons = CLIENT_OPTIONS
    .map((option) => {
      const supported = supportedIds.has(option.id);
      const active = selectedIds.has(option.id);
      const chosen = interactive && selectedClient === option.id;
      const checking = isClientChecking(key, option.id);
      const checked = wasClientChecked(key, option.id);
      const supportLabel = checking
        ? t('clientChecking')
        : supported
        ? t('clientSupported')
        : (checked ? t('clientUnsupported') : t('clientNotChecked'));
      const title = `${t('selectClientTitle', { client: option.label })} · ${supportLabel}`;
      const classes = [
        'client-icon',
        option.id,
        checking ? 'checking' : (supported ? 'supported' : 'unsupported'),
        !checking && !supported && !checked ? 'unchecked' : '',
        active ? 'active-client' : '',
        chosen ? 'chosen' : ''
      ].filter(Boolean).join(' ');
      if (!interactive) {
        return `
          <span
            class="${escapeHtml(classes)}"
            title="${escapeHtml(title)}"
            aria-label="${escapeHtml(title)}"
            role="img"
          >
            <img src="${escapeHtml(option.icon)}" alt="" aria-hidden="true">
          </span>
        `;
      }
      return `
        <button
          type="button"
          class="${escapeHtml(classes)}"
          data-act="select-client"
          data-client="${escapeHtml(option.id)}"
          title="${escapeHtml(title)}"
          aria-label="${escapeHtml(title)}"
          aria-pressed="${chosen ? 'true' : 'false'}"
        >
          <img src="${escapeHtml(option.icon)}" alt="" aria-hidden="true">
        </button>
      `;
    })
    .join('');
  const labels = CLIENT_OPTIONS
    .map((option) => {
      const checking = isClientChecking(key, option.id);
      const checked = wasClientChecked(key, option.id);
      const supportLabel = checking
        ? t('clientChecking')
        : supportedIds.has(option.id)
        ? t('clientSupported')
        : (checked ? t('clientUnsupported') : t('clientNotChecked'));
      return `${option.label}: ${supportLabel}`;
    })
    .join(', ');
  return `<div class="client-icons" aria-label="${escapeHtml(t('supportedClients'))}: ${escapeHtml(labels)}">${icons}</div>`;
}

function renderClientFilterBar() {
  const bar = $('clientFilterBar');
  if (!bar) return;
  const allButton = $('allKeysFilter');
  if (allButton) {
    const allSelected = clientFilters.size === 0;
    allButton.classList.toggle('selected', allSelected);
    allButton.setAttribute('aria-pressed', allSelected ? 'true' : 'false');
  }
  bar.setAttribute('aria-label', t('filterByClient'));
  bar.innerHTML = CLIENT_OPTIONS.map((option) => {
    const selected = clientFilters.has(option.id);
    return `
      <button
        type="button"
        class="client-filter-btn${selected ? ' selected' : ''}"
        data-client="${escapeHtml(option.id)}"
        aria-pressed="${selected ? 'true' : 'false'}"
        title="${escapeHtml(option.label)}"
        aria-label="${escapeHtml(option.label)}"
      >
        <img src="${escapeHtml(option.icon)}" alt="" aria-hidden="true">
      </button>
    `;
  }).join('');
}

function applyStaticText() {
  document.documentElement.lang = currentLanguage();
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    node.textContent = t(node.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-title]').forEach((node) => {
    node.title = t(node.dataset.i18nTitle);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => {
    node.placeholder = t(node.dataset.i18nPlaceholder);
  });
  $('languageSelect').value = languageMode();
  renderUpdateStatus();
}

let installedVersion = '';
let availableUpdate = null;
let updateStatus = 'updateChecking';
let checkingUpdate = false;
let autoPromptPending = false;

function renderUpdateStatus() {
  const tag = availableUpdate?.tag;
  $('versionButton').setAttribute('aria-label', `${installedVersion} · ${t('checkUpdates')}`);
  $('updateTitle').textContent = t(tag ? 'updateAvailable' : 'checkUpdates');
  $('updateStatus').textContent = tag
    ? t('updatePrompt', { current: installedVersion, latest: tag })
    : t(updateStatus, { version: installedVersion });
  $('updateDismiss').textContent = t(tag ? 'updateLater' : 'close');
  $('updateDownload').hidden = $('updateChanges').hidden = !tag;
  if (!tag) return;
  const { commits, totalCommits } = availableUpdate;
  const summary = $('updateSummary');
  summary.hidden = totalCommits > 0 && commits.length === totalCommits;
  if (!summary.hidden) {
    const key = totalCommits === null ? 'updateLogFailed' : totalCommits === 0 ? 'updateLogEmpty' : 'updateLogPartial';
    summary.textContent = t(key, { shown: commits.length, total: totalCommits });
  }
}

function showPendingUpdate() {
  if (!autoPromptPending || checkingUpdate || document.querySelector('dialog[open]')) return;
  autoPromptPending = false;
  $('updateDialog').showModal();
}

document.addEventListener('close', showPendingUpdate, true);

async function checkForUpdate(manual) {
  if (manual) {
    autoPromptPending = false;
    $('updateOpenError').hidden = true;
    $('updateDialog').showModal();
  }
  if (checkingUpdate) return;
  checkingUpdate = true;
  autoPromptPending = !manual;
  availableUpdate = null;
  updateStatus = 'updateChecking';
  renderUpdateStatus();
  try {
    availableUpdate = await window.keydock.checkForUpdate();
    updateStatus = 'updateCurrent';
    if (availableUpdate) {
      $('updateCommits').replaceChildren(...availableUpdate.commits.map((message) => {
        const item = document.createElement('li');
        item.textContent = message;
        return item;
      }));
      $('updateCommits').hidden = availableUpdate.commits.length === 0;
    }
  } catch {
    updateStatus = 'updateFailed';
  } finally {
    checkingUpdate = false;
    autoPromptPending = autoPromptPending && Boolean(availableUpdate);
    $('versionButton').classList.toggle('has-update', Boolean(availableUpdate));
    renderUpdateStatus();
    showPendingUpdate();
  }
}

async function openUpdatePage(page) {
  if (!availableUpdate) return;
  try {
    await window.keydock.openUpdatePage(availableUpdate.tag, page);
    $('updateOpenError').hidden = true;
    if (page === 'release') $('updateDialog').close();
  } catch {
    $('updateOpenError').hidden = false;
  }
}

async function initUpdates() {
  if (!window.keydock?.appVersion) return;
  installedVersion = await window.keydock.appVersion();
  $('versionButton').textContent = installedVersion;
  $('versionButton').hidden = false;
  await checkForUpdate(false);
}

$('versionButton').addEventListener('click', () => checkForUpdate(true));
$('updateDownload').addEventListener('click', () => openUpdatePage('release'));
$('updateCompare').addEventListener('click', () => openUpdatePage('compare'));

function requireBridge() {
  if (window.keydock && typeof window.keydock.addKey === 'function') return true;
  $('message').textContent = t('noBridge');
  return false;
}

function updateBusyIndicator() {
  const hasLocalWork = draftTestRunning || editTestRunning || manualClientChecks.size > 0;
  $('busy').classList.toggle('hidden', !(busy || startupAutoCheckRunning || hasLocalWork));
}

function syncActionControls() {
  $('confirmAdd').disabled = busy || draftTestRunning || !draftValidation?.valid || !$('newModelField').value.trim();
  const draftAction = manualProbeRequired ? 'test' : 'fetchModels';
  $('validateNewButton').dataset.i18n = draftAction;
  $('validateNewButton').textContent = t(draftAction);
  $('validateNewButton').disabled = busy || draftTestRunning || (manualProbeRequired && !$('newModelField').value.trim());
  $('validateNewButton').setAttribute('aria-busy', draftTestRunning ? 'true' : 'false');
  const editButton = $('validateEditButton');
  if (editButton) {
    editButton.disabled = busy || editTestRunning;
    editButton.setAttribute('aria-busy', editTestRunning ? 'true' : 'false');
  }
  $('saveEdit').disabled = busy || editTestRunning;
  $('addButton').disabled = busy;
}

function setDraftTesting(value) {
  draftTestRunning = value;
  updateBusyIndicator();
  syncActionControls();
}

function stopDraftTesting() {
  draftTestActive = 0;
  setDraftTesting(false);
}

function setEditTesting(value) {
  editTestRunning = value;
  updateBusyIndicator();
  syncActionControls();
}

function stopEditTesting() {
  editTestActive = 0;
  setEditTesting(false);
}

function setManualClientChecking(id, client, value) {
  const checkKey = clientCheckKey(id, client);
  if (value) manualClientChecks.add(checkKey);
  else manualClientChecks.delete(checkKey);
  updateBusyIndicator();
}

function setBusy(value, message) {
  busy = value;
  updateBusyIndicator();
  if (message) $('message').textContent = message;
  syncActionControls();
  document.querySelectorAll('.key-card button, .active-card button').forEach((node) => {
    const action = node.dataset.act;
    if (action === 'select-client' || action === 'detail') return;
    if (value) {
      if (!node.disabled) {
        node.dataset.busyDisabled = 'true';
        node.disabled = true;
      }
    } else if (node.dataset.busyDisabled === 'true') {
      delete node.dataset.busyDisabled;
      node.disabled = false;
    }
  });
}

function isKeyInUse(key) {
  return !!(key?.active || activeClientIdsForKey(key).length > 0);
}

function isNetworkVerified(key) {
  return supportedClientIdsForKey(key).length > 0 || (!!key?.available && !key.modelCatalogCheckedAt);
}

function isClientVerified(key, client) {
  const id = normalizeClientIds([client])[0];
  return !!(id && supportedClientIdsForKey(key).includes(id));
}

function wasNetworkChecked(key) {
  if (key?.clientSupportCheckedAt || (key?.lastValidatedAt && !key.modelCatalogCheckedAt)) return true;
  return CLIENT_OPTIONS.some((option) => wasClientChecked(key, option.id));
}

function verificationStatus(key, client = '') {
  if (!key) return '-';
  const selectedClient = normalizeClientIds([client])[0];
  if (selectedClient) {
    if (isClientVerified(key, selectedClient)) return t('available');
    if (wasClientChecked(key, selectedClient)) return t('unavailable');
    return t('notChecked');
  }
  if (isNetworkVerified(key)) return t('available');
  if (wasNetworkChecked(key)) return t('unavailable');
  return t('notNetworkVerified');
}

function keyStatus(key, client = '') {
  if (!key) return '-';
  const selectedClient = normalizeClientIds([client])[0];
  if (selectedClient && isClientChecking(key, selectedClient)) {
    return t('clientChecking');
  }
  const progress = startupCheckProgress(key);
  if (!selectedClient && progress.running) {
    return t('startupCheckingProgress', { done: progress.done, total: progress.total });
  }
  const selectedClientFailed = selectedClient && wasClientChecked(key, selectedClient) && !isClientVerified(key, selectedClient);
  const selectedClientActive = selectedClient && activeClientIdsForKey(key).includes(selectedClient);
  if (selectedClient && !selectedClientActive && !selectedClientFailed && !isClientVerified(key, selectedClient) && !wasClientChecked(key, selectedClient)) {
    return t('notChecked');
  }
  if (selectedClient && !selectedClientActive) {
    return verificationStatus(key, selectedClient);
  }
  if (isKeyInUse(key)) {
    if (selectedClientFailed) return t('unavailable');
    if (isNetworkVerified(key)) return activeUsageLabel(key);
    return activeClientIdsForKey(key).length > 0
      ? t('activeNetworkUnverified')
      : t('configuredInCodexUnverified');
  }
  if (hasStartupChecksRunning(key) && !selectedClient) {
    return t('startupCheckingProgress', { done: progress.done, total: progress.total });
  }
  return verificationStatus(key, selectedClient);
}

// Describe where the active key is currently consumed, based on which Codex
// surfaces are actually running on this machine. Falls back to "written to
// config" when nothing is detected running.
function activeUsageLabel(key = null) {
  const activeIds = activeClientIdsForKey(key);
  if (activeIds.length > 0) {
    const runningIds = runningClientIdsForKey(key);
    const clients = clientLabels(runningIds.length > 0 ? runningIds : activeIds);
    return t(runningIds.length > 0 ? 'activeClientsRunning' : 'activeClientsConfig', { clients });
  }
  const appRunning = !!codexInfo?.codexDesktopRunning;
  const cliRunning = !!codexInfo?.codexCliRunning;
  if (appRunning && cliRunning) return t('activeInCodexBoth');
  if (appRunning) return t('activeInCodexApp');
  if (cliRunning) return t('activeInCodexCli');
  return t('activeInCodexConfig');
}

function keyStatusClass(key, client = '') {
  if (!key) return 'idle';
  const selectedClient = normalizeClientIds([client])[0];
  if (selectedClient && isClientChecking(key, selectedClient)) return 'pending';
  if (!selectedClient && startupCheckProgress(key).running) return 'pending';
  if (selectedClient && wasClientChecked(key, selectedClient) && !isClientVerified(key, selectedClient)) return 'bad';
  if (selectedClient && !activeClientIdsForKey(key).includes(selectedClient) && !isClientVerified(key, selectedClient) && !wasClientChecked(key, selectedClient)) return 'idle';
  if (isKeyInUse(key) || isNetworkVerified(key)) return 'ok';
  if (wasNetworkChecked(key)) return 'bad';
  return 'idle';
}

function activeKey() {
  return keys.find((key) => key.active) || keys.find((key) => activeClientIdsForKey(key).length > 0) || null;
}

function renderActiveCard() {
  const card = $('activeCard');
  const active = activeKey();
  const profile = codexInfo?.codexProfile;

  if (active) {
    const modelText = active.model || t('noModels');
    const clientIcons = renderClientIcons(active, { interactive: false });
    const verified = isNetworkVerified(active);
    const statusClient = selectedClientForKey(active);
    const statusClass = keyStatusClass(active, statusClient);
    card.className = `active-card ${statusClass}`;
    card.innerHTML = `
      <div class="active-top">
        <div class="active-name">
          <span class="dot ${statusClass}"></span>
          <strong>${escapeHtml(active.label || '-')}</strong>
          <span class="badge">${escapeHtml(t('activeBadge'))}</span>
          <span class="badge subtle">${escapeHtml(t(verified ? 'networkVerifiedBadge' : 'networkUnverifiedBadge'))}</span>
        </div>
        <span class="active-status ${statusClass}">${escapeHtml(keyStatus(active, statusClient))}</span>
      </div>
      <div class="active-client-row">${clientIcons}</div>
      <div class="active-grid">
        <div><span>${escapeHtml(t('baseUrl'))}</span><code>${escapeHtml(active.baseUrl || DEFAULT_BASE_URL)}</code></div>
        <div><span>${escapeHtml(t('apiKey'))}</span><code>${escapeHtml(active.maskedKey || '-')}</code></div>
        <div><span>${escapeHtml(t('model'))}</span><code>${escapeHtml(modelText)}</code></div>
      </div>
      <div class="active-actions">
        <button type="button" data-copy="baseUrl">${escapeHtml(t('copyBaseUrl'))}</button>
        <button type="button" data-copy="maskedKey">${escapeHtml(t('copyMaskedKey'))}</button>
      </div>
    `;
    return;
  }

  if (profile?.configured) {
    card.className = 'active-card ok';
    card.innerHTML = `
      <div class="active-top">
        <div class="active-name">
          <span class="dot ok"></span>
          <strong>${escapeHtml(profile.label || 'Codex')}</strong>
          <span class="badge subtle">${escapeHtml(t('configuredBadge'))}</span>
          <span class="badge subtle">${escapeHtml(t('networkUnverifiedBadge'))}</span>
        </div>
        <span class="active-status">${escapeHtml(t('configuredInCodexUnverified'))}</span>
      </div>
      <div class="active-grid">
        <div><span>${escapeHtml(t('baseUrl'))}</span><code>${escapeHtml(profile.baseUrl || DEFAULT_BASE_URL)}</code></div>
        <div><span>${escapeHtml(t('apiKey'))}</span><code>${escapeHtml(profile.maskedKey || '-')}</code></div>
        <div><span>${escapeHtml(t('model'))}</span><code>${escapeHtml(profile.model || t('noModels'))}</code></div>
      </div>
    `;
    return;
  }

  card.className = 'active-card empty';
  card.innerHTML = `
    <div class="active-empty">
      <span class="dot idle"></span>
      <div>
        <strong>${escapeHtml(t('noActiveTitle'))}</strong>
        <p>${escapeHtml(t('codexNeedsSetup'))}</p>
      </div>
      <button type="button" id="activeAddButton" class="primary">${escapeHtml(t('addApiKey'))}</button>
    </div>
  `;
  const addBtn = $('activeAddButton');
  if (addBtn) addBtn.addEventListener('click', openAddDialog);
}

function visibleKeys() {
  const query = filterText.trim().toLowerCase();
  const selectedClients = Array.from(clientFilters);
  return keys.filter((key) => {
    const ids = clientIdsForKey(key);
    if (selectedClients.length > 0 && !selectedClients.every((id) => ids.includes(id))) {
      return false;
    }
    if (!query) return true;
    const models = Array.isArray(key.models) ? key.models.join(' ') : '';
    const clients = ids.map((id) => clientOption(id)?.label || id).join(' ');
    return [key.label, key.baseUrl, key.maskedKey, key.model, models, clients]
      .join(' ')
      .toLowerCase()
      .includes(query);
  });
}

function renderKeyGrid() {
  const grid = $('keyGrid');
  grid.innerHTML = '';
  const list = visibleKeys();
  $('emptyState').classList.toggle('hidden', keys.length !== 0);

  if (keys.length === 0) return;
  if (list.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'muted-box';
    empty.textContent = t('noMatches');
    grid.append(empty);
    return;
  }

  for (const key of list) {
    const modelCount = Array.isArray(key.models) ? key.models.length : 0;
    const selectedClient = selectedClientForKey(key);
    const statusClass = keyStatusClass(key, selectedClient);
    const selectedClientChecking = isClientChecking(key, selectedClient);
    const showDetail = statusClass === 'bad' && !!clientDetailMessage(key, selectedClient);
    const inUse = isKeyInUse(key);
    const verified = isNetworkVerified(key);
    const card = document.createElement('article');
    card.className = `key-card${inUse ? ' active' : ''}`;
    card.dataset.id = key.id;
    card.innerHTML = `
      <div class="key-card-head">
        <span class="dot ${statusClass}"></span>
        <strong>${escapeHtml(key.label || '-')}</strong>
        ${inUse ? `<span class="badge">${escapeHtml(t('activeBadge'))}</span>` : ''}
        ${inUse ? `<span class="badge subtle">${escapeHtml(t(verified ? 'networkVerifiedBadge' : 'networkUnverifiedBadge'))}</span>` : ''}
      </div>
      <code class="masked">${escapeHtml(key.maskedKey || '-')}</code>
      <div class="key-meta">
        <span class="url" title="${escapeHtml(key.baseUrl || '')}">${escapeHtml(key.baseUrl || DEFAULT_BASE_URL)}</span>
        <span class="model">${escapeHtml(key.model || (modelCount ? t('modelsBadge', { count: modelCount }) : '-'))}</span>
      </div>
      ${renderClientIcons(key)}
      <div class="status-line ${statusClass}">
        <span class="status-text">${escapeHtml(keyStatus(key, selectedClient))}</span>
        ${showDetail ? `<button type="button" class="detail-btn" data-act="detail" title="${escapeHtml(t('detailTitle'))}" aria-label="${escapeHtml(t('detailTitle'))}">&#9432;</button>` : ''}
      </div>
      <div class="card-actions">
        <button type="button" class="primary" data-act="switch">${escapeHtml(t('switchAction'))}</button>
        <button type="button" data-act="check" title="${escapeHtml(t('checkSelectedClientTitle'))}" aria-label="${escapeHtml(t('checkSelectedClientTitle'))}" ${selectedClientChecking ? 'disabled' : ''}>${escapeHtml(t('check'))}</button>
        <button type="button" data-act="edit">${escapeHtml(t('edit'))}</button>
        <button type="button" class="danger" data-act="delete">${escapeHtml(t('delete'))}</button>
      </div>
    `;
    grid.append(card);
  }
}

function render() {
  applyStaticText();
  renderClientFilterBar();
  renderActiveCard();
  renderKeyGrid();
}

function requireValue(id, messageKey) {
  const value = $(id).value.trim();
  if (!value) {
    $(id).focus();
    $('message').textContent = t(messageKey);
    return null;
  }
  return value;
}

async function refresh() {
  if (!requireBridge()) {
    keys = [];
    render();
    return;
  }
  keys = await window.keydock.listKeys();
  pruneSelectedClients();
  render();
}

async function withAction(message, action) {
  try {
    setBusy(true, message);
    const result = await action();
    await refresh();
    return result;
  } catch (error) {
    $('message').textContent = errorText(error);
    return null;
  } finally {
    setBusy(false);
  }
}

async function exportKeysToFile() {
  if (!requireBridge()) return;
  try {
    setBusy(true, t('exportKeys'));
    // The backend writes the file into the Downloads folder directly because
    // blob downloads do not work inside the Tauri webview.
    const result = await window.keydock.exportKeys();
    if (!result || result.count === 0) {
      $('message').textContent = t('exportEmpty');
      return;
    }
    if (result.cancelled) {
      $('message').textContent = t('exportCancelled');
      return;
    }
    $('message').textContent = t('exportDone', { count: result.count, path: result.path });
  } catch (error) {
    $('message').textContent = t('exportFailed', { message: errorText(error) });
  } finally {
    setBusy(false);
  }
}

async function importKeysFromFile(event) {
  const input = event.target;
  const file = input.files && input.files[0];
  // Reset so selecting the same file again still fires `change`.
  input.value = '';
  if (!file) return;
  if (!requireBridge()) return;
  try {
    setBusy(true, t('importKeys'));
    const content = await file.text();
    const summary = await window.keydock.importKeys({ content });
    await refresh();
    await loadDiagnostics();
    $('message').textContent = t('importDone', {
      added: summary?.added ?? 0,
      skipped: summary?.skipped ?? 0
    });
  } catch (error) {
    $('message').textContent = t('importFailed', { message: errorText(error) });
  } finally {
    setBusy(false);
  }
}

async function copyText(value) {
  const text = String(value || '').trim();
  if (!text) return;
  await navigator.clipboard.writeText(text);
  $('message').textContent = t('copied');
}

/* ---------- Model combobox ---------- */

const comboModels = new WeakMap();

function comboMenu(combo) {
  return combo.querySelector('.combo-menu');
}

function comboInput(combo) {
  return combo.querySelector('.combo-input');
}

function renderComboMenu(combo, query = '') {
  const menu = comboMenu(combo);
  const input = comboInput(combo);
  if (!menu || !input) return;
  const models = comboModels.get(combo) || [];
  // Opening a selected value must show the entire catalog. Only typing filters it.
  const filter = query.trim().toLowerCase();
  const matches = filter ? models.filter((model) => model.toLowerCase().includes(filter)) : models;
  menu.innerHTML = '';
  if (matches.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'combo-empty';
    empty.textContent = t(models.length ? 'noMatchingModels' : 'noModels');
    menu.append(empty);
    return;
  }
  for (const model of matches) {
    const option = document.createElement('li');
    option.className = 'combo-option';
    option.textContent = model;
    option.dataset.value = model;
    option.id = `${combo.id}-option-${menu.children.length}`;
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', String(model === input.value));
    if (model === input.value) option.classList.add('selected');
    menu.append(option);
  }
}

function closeAllCombos(except) {
  document.querySelectorAll('.combo').forEach((combo) => {
    if (combo === except) return;
    closeCombo(combo);
  });
}

function positionComboMenu(combo) {
  const bounds = combo.getBoundingClientRect();
  const dialog = combo.closest('dialog')?.getBoundingClientRect();
  const top = Math.max(0, dialog?.top ?? 0) + 8;
  const bottom = Math.min(window.innerHeight, dialog?.bottom ?? window.innerHeight) - 8;
  const below = bottom - bounds.bottom - 4;
  const above = bounds.top - top - 4;
  const upwards = below < 160 && above > below;
  combo.classList.toggle('drop-up', upwards);
  combo.style.setProperty('--combo-menu-height', `${Math.max(32, Math.min(208, upwards ? above : below))}px`);
}

function openCombo(combo, query = '') {
  closeAllCombos(combo);
  renderComboMenu(combo, query);
  positionComboMenu(combo);
  comboMenu(combo)?.classList.remove('hidden');
  combo.classList.add('open');
  comboInput(combo)?.setAttribute('aria-expanded', 'true');
  comboInput(combo)?.removeAttribute('aria-activedescendant');
}

function closeCombo(combo) {
  comboMenu(combo)?.classList.add('hidden');
  combo.classList.remove('open');
  comboInput(combo)?.setAttribute('aria-expanded', 'false');
  comboInput(combo)?.removeAttribute('aria-activedescendant');
}

function selectComboOption(combo, option) {
  const input = comboInput(combo);
  if (!input || !option) return;
  if (input.value !== option.dataset.value) {
    input.value = option.dataset.value || '';
    // Apply the same validation rules as a typed change.
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  closeCombo(combo);
  input.focus();
}

function initCombo(combo) {
  if (!combo) return;
  const input = comboInput(combo);
  const toggle = combo.querySelector('.combo-toggle');
  const menu = comboMenu(combo);
  if (!input || !toggle || !menu) return;
  menu.id = `${combo.id}-listbox`;
  menu.setAttribute('role', 'listbox');
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', menu.id);
  input.setAttribute('aria-expanded', 'false');
  toggle.addEventListener('click', (event) => {
    event.preventDefault();
    if (combo.classList.contains('open')) {
      closeCombo(combo);
    } else {
      openCombo(combo);
      input.focus();
    }
  });
  input.addEventListener('click', () => openCombo(combo));
  input.addEventListener('input', () => openCombo(combo, input.value));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && combo.classList.contains('open')) {
      event.preventDefault();
      event.stopPropagation();
      closeCombo(combo);
    } else if (event.key === 'Tab') {
      closeCombo(combo);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!combo.classList.contains('open')) openCombo(combo);
      const options = [...menu.querySelectorAll('.combo-option')];
      if (!options.length) return;
      let index = options.findIndex((option) => option.id === input.getAttribute('aria-activedescendant'));
      if (index < 0) index = event.key === 'ArrowDown' ? 0 : options.length - 1;
      else index = (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
      options.forEach((option, i) => option.classList.toggle('active', i === index));
      input.setAttribute('aria-activedescendant', options[index].id);
      options[index].scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && combo.classList.contains('open')) {
      event.preventDefault();
      const active = menu.querySelector('.combo-option.active');
      if (active) selectComboOption(combo, active);
      else closeCombo(combo);
    }
  });
  // Use mousedown so the value is set before the input loses focus.
  menu.addEventListener('mousedown', (event) => {
    const option = event.target.closest('.combo-option');
    if (!option) return;
    event.preventDefault();
    selectComboOption(combo, option);
  });
  combo.closest('dialog')?.addEventListener('close', () => closeCombo(combo));
}

function setModelOptions(input, models, selectedModel) {
  const normalized = [...new Set((Array.isArray(models) ? models : [])
    .filter((model) => typeof model === 'string')
    .map((model) => model.trim()).filter(Boolean))];
  const combo = input.closest('.combo');
  if (combo) comboModels.set(combo, normalized);
  if (selectedModel) {
    input.value = selectedModel;
  } else if (normalized.length > 0) {
    input.value = normalized[0];
  } else {
    input.value = selectedModel || '';
  }
  if (combo) renderComboMenu(combo);
}

/* ---------- Add dialog ---------- */

function modelFailureSummary(result, model) {
  const detail = String(result?.message || '');
  if (model && /model.{0,180}is not supported by any configured account|model_not_found|不支持所选模型/i.test(detail)) {
    return t('modelUnavailable', { model });
  }
  return t('modelProbeFailed');
}

function setAddStatus(text, state = '', detail = '') {
  $('addDetails').open = false;
  $('addDetails').classList.toggle('hidden', !detail);
  $('addDetailBody').textContent = detail;
  const node = $('addStatus');
  if (!node) return;
  if (!text) {
    node.textContent = '';
    node.className = 'dialog-status hidden';
    return;
  }
  node.textContent = text;
  node.className = `dialog-status${state ? ` ${state}` : ''}`;
}

function clearDraftValidation({ resetModels = false } = {}) {
  draftTestSeq += 1;
  draftValidation = null;
  if (resetModels) {
    manualProbeRequired = false;
    setModelOptions($('newModelField'), [], '');
  }
  setAddStatus('');
  syncActionControls();
}

async function testDraftKey() {
  if (!requireBridge()) {
    setAddStatus(t('noBridge'), 'bad');
    return null;
  }
  const label = $('newName').value.trim();
  const baseUrl = $('newBaseUrl').value.trim();
  const apiKey = $('newKey').value.trim();
  if (!label) {
    $('newName').focus();
    setAddStatus(t('missingName'), 'bad');
    return null;
  }
  if (!baseUrl) {
    $('newBaseUrl').focus();
    setAddStatus(t('missingBaseUrl'), 'bad');
    return null;
  }
  if (!apiKey) {
    $('newKey').focus();
    setAddStatus(t('missingApiKey'), 'bad');
    return null;
  }
  const probeModel = manualProbeRequired ? $('newModelField').value.trim() : '';
  if (manualProbeRequired && !probeModel) return null;
  setAddStatus(t(probeModel ? 'testingDraft' : 'fetchingModels'), 'pending');
  const token = ++draftTestSeq;
  draftTestActive = token;
  try {
    setDraftTesting(true);
    const result = probeModel
      ? await window.keydock.testDraftKey({ baseUrl, apiKey, model: probeModel })
      : await window.keydock.fetchKeyModels({ baseUrl, apiKey });
    if (token !== draftTestSeq) return null;
    if (!result?.valid) {
      clearDraftValidation();
      const code = result?.statusCode;
      if (!probeModel && [404, 405].includes(code)) manualProbeRequired = true;
      const summary = probeModel ? modelFailureSummary(result, probeModel)
        : manualProbeRequired ? t('catalogMissing')
        : [401, 403].includes(code) ? t('catalogDenied', { code }) : t('fetchModelsFailed');
      setAddStatus(summary, 'bad', result?.message);
      return null;
    }
    const models = result.models || [];
    const input = $('newModelField');
    setModelOptions(input, models, probeModel || input.value.trim());
    draftValidation = result;
    if (probeModel) {
      const clients = result.supportedClients.map(id => clientOption(id)?.label || id);
      setAddStatus(t('clientValid', { client: clients.join(', ') }), 'ok');
    } else {
      setAddStatus(models.length ? t('modelsFetched', { count: models.length }) : t('modelListingEmpty'), 'ok');
    }
    return result;
  } catch (error) {
    if (token === draftTestSeq) {
      clearDraftValidation();
      setAddStatus(t(probeModel ? 'modelProbeFailed' : 'fetchModelsFailed'), 'bad', errorText(error));
    }
    return null;
  } finally {
    if (draftTestActive === token) {
      draftTestActive = 0;
      setDraftTesting(false);
    }
  }
}

async function addDraftKey() {
  const label = requireValue('newName', 'missingName');
  const baseUrl = requireValue('newBaseUrl', 'missingBaseUrl');
  const apiKey = requireValue('newKey', 'missingApiKey');
  if (!label || !baseUrl || !apiKey) return null;
  if (!draftValidation?.valid) return null;
  const model = $('newModelField').value.trim();
  if (!model) {
    $('newModelField').focus();
    setAddStatus(t('modelRequiredManual'), 'bad');
    syncActionControls();
    return null;
  }
  if (!requireBridge()) return null;
  return withAction(t('checkingBeforeSave'), () => window.keydock.addKey({
    label,
    baseUrl,
    apiKey,
    model,
    validation: { ...draftValidation, model }
  }));
}

function resetAddForm() {
  $('newName').value = 'OpenAI';
  $('newBaseUrl').value = DEFAULT_BASE_URL;
  $('newKey').value = '';
  $('newKey').type = 'password';
  updateRevealIcon();
  clearDraftValidation({ resetModels: true });
}

function openAddDialog() {
  resetAddForm();
  $('addDialog').showModal();
  $('newKey').focus();
}

/* ---------- Edit dialog ---------- */

function setEditStatus(text, state = '') {
  const node = $('editStatus');
  if (!node) return;
  if (!text) {
    node.textContent = '';
    node.className = 'dialog-status hidden';
    return;
  }
  node.textContent = text;
  node.className = `dialog-status${state ? ` ${state}` : ''}`;
}

function editFingerprint() {
  return [
    editingId || '',
    $('editBaseUrl').value.trim(),
    $('editKey').value.trim()
  ].join('\n');
}

function clearEditValidation() {
  editTestSeq += 1;
  editModelListing = null;
  setEditStatus('');
}

function openEditDialog(id) {
  const key = keys.find((item) => item.id === id);
  if (!key) return;
  editingId = id;
  $('editName').value = key.label || '';
  $('editBaseUrl').value = key.baseUrl || DEFAULT_BASE_URL;
  $('editKey').value = '';
  $('editKey').type = 'password';
  updateEditRevealIcon();
  setModelOptions($('editModelField'), key.models, key.model);
  clearEditValidation();
  setEditStatus('');
  $('editDialog').showModal();
}

async function fetchEditModels() {
  if (!editingId) return null;
  if (!requireBridge()) {
    setEditStatus(t('noBridge'), 'bad');
    return null;
  }
  const baseUrl = $('editBaseUrl').value.trim();
  const apiKey = $('editKey').value.trim();
  if (!baseUrl) {
    $('editBaseUrl').focus();
    setEditStatus(t('missingBaseUrl'), 'bad');
    return null;
  }
  setEditStatus(t('fetchingModels'), 'pending');
  // Read only the model catalog with these credentials. A blank key uses the
  // saved secret; model selection is independent from catalog authentication.
  const token = ++editTestSeq;
  editTestActive = token;
  const fingerprint = editFingerprint();
  try {
    setEditTesting(true);
    $('message').textContent = t('fetchingModels');
    const result = await window.keydock.fetchKeyModels({ id: editingId, baseUrl, apiKey });
    if (token !== editTestSeq || fingerprint !== editFingerprint()) return null;
    if (!result?.valid) {
      clearEditValidation();
      setModelOptions($('editModelField'), [], $('editModelField').value);
      setEditStatus(result?.message || t('fetchModelsFailed'), 'bad');
      return null;
    }
    const models = Array.isArray(result.models) ? result.models : [];
    const model = $('editModelField').value.trim();
    setModelOptions($('editModelField'), models, !models.length || models.includes(model) ? model : models[0]);
    editModelListing = { ...result, fingerprint: editFingerprint() };
    setEditStatus(
      models.length ? t('modelsFetched', { count: models.length }) : t('modelListingEmpty'),
      'ok'
    );
    return result;
  } catch (error) {
    if (token === editTestSeq) {
      clearEditValidation();
      setEditStatus(errorText(error, 'fetchModelsFailed'), 'bad');
    }
    return null;
  } finally {
    if (editTestActive === token) {
      editTestActive = 0;
      setEditTesting(false);
    }
  }
}

async function saveEdit() {
  if (!editingId) return;
  const label = requireValue('editName', 'missingName');
  const baseUrl = requireValue('editBaseUrl', 'missingBaseUrl');
  if (!label || !baseUrl) return;
  const apiKey = $('editKey').value.trim();
  const modelListing = editModelListing?.valid && editModelListing.fingerprint === editFingerprint()
    ? editModelListing
    : undefined;
  const record = await withAction(t('savingDetails'), () => window.keydock.updateMetadata({
    id: editingId,
    label,
    baseUrl,
    model: $('editModelField').value,
    apiKey: apiKey || undefined,
    modelListing
  }));
  if (!record) return;
  $('message').textContent = record.active ? `${t('detailsSaved')} ${t('cliReminder')}` : t('detailsSaved');
  $('editDialog').close();
  editingId = null;
  clearEditValidation();
}

/* ---------- Detail & confirm dialogs ---------- */

function openDetailDialog(id, client = '') {
  const key = keys.find((item) => item.id === id);
  const selectedClient = normalizeClientIds([client])[0] || selectedClientForKey(key);
  const option = clientOption(selectedClient);
  const message = clientDetailMessage(key, selectedClient) || t('notChecked');
  $('detailBody').textContent = option
    ? `${t('detailForClient', { client: option.label })}\n\n${message}`
    : message;
  $('detailDialog').showModal();
}

function customConfirm(message, confirmLabel) {
  return new Promise((resolve) => {
    const dialog = $('confirmDialog');
    $('confirmMessage').textContent = message;
    if (confirmLabel) $('confirmOk').textContent = confirmLabel;
    let decided = false;
    const finish = (result) => {
      if (decided) return;
      decided = true;
      $('confirmOk').removeEventListener('click', onOk);
      $('confirmCancel').removeEventListener('click', onCancel);
      dialog.removeEventListener('cancel', onCancelEvent);
      if (dialog.open) dialog.close();
      resolve(result);
    };
    const onOk = () => finish(true);
    const onCancel = () => finish(false);
    const onCancelEvent = (event) => {
      event.preventDefault();
      finish(false);
    };
    $('confirmOk').addEventListener('click', onOk);
    $('confirmCancel').addEventListener('click', onCancel);
    dialog.addEventListener('cancel', onCancelEvent);
    dialog.showModal();
  });
}

/* ---------- Card actions ---------- */

async function switchKeyClient(id, client) {
  const option = clientOption(client);
  if (!option) return;
  const result = await withAction(
    client === 'codex' ? t('switching') : t('switchingClient', { client: option.label }),
    () => window.keydock.switchKeyClient({ id, client })
  );
  if (result) {
    if (client === 'codex') {
      let head;
      if (result.warning) head = result.warning;
      else if (result.restarted) head = t('switchedRestarted');
      else head = t('switchedNoClient');
      $('message').textContent = `${head} ${t('cliReminder')}`;
      return;
    }
    const head = result.warning
      ? result.warning
      : result.restarted
        ? t('switchedClientRestarted', { client: option.label })
        : t('switchedClientNoRestart', { client: option.label });
    $('message').textContent = head;
  }
}

async function checkKeyClient(id, client) {
  const option = clientOption(client);
  if (!option) return;
  const key = keys.find((item) => item.id === id);
  if (isClientChecking(key, client)) {
    $('message').textContent = t('checkingClient', { client: option.label });
    return;
  }
  setManualClientChecking(id, client, true);
  render();
  $('message').textContent = t('checkingClient', { client: option.label });
  await new Promise((resolve) => requestAnimationFrame(resolve));
  try {
    const result = await window.keydock.validateKeyClient({ id, client });
    await refresh();
    $('message').textContent = result?.supportedClients?.includes(client)
      ? t('clientValid', { client: option.label })
      : modelFailureSummary(result, key?.model);
  } catch (error) {
    $('message').textContent = errorText(error);
  } finally {
    setManualClientChecking(id, client, false);
    render();
  }
}

async function deleteKey(id) {
  const key = keys.find((item) => item.id === id);
  if (key?.active || activeClientIdsForKey(key).length > 0) {
    $('message').textContent = t('cannotDeleteActive');
    return;
  }
  const confirmed = await customConfirm(t('deleteConfirm'), t('delete'));
  if (!confirmed) return;
  await withAction(t('deletingKey'), () => window.keydock.deleteKey({ id }));
  $('message').textContent = t('keyDeleted');
}

/* ---------- Wiring ---------- */

const EYE_OPEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

function updateRevealIconFor(inputId, buttonId) {
  const input = $(inputId);
  const button = $(buttonId);
  if (!input || !button) return;
  const revealed = input.type === 'text';
  button.innerHTML = revealed ? EYE_OFF : EYE_OPEN;
  const label = t(revealed ? 'hideKey' : 'showKey');
  button.title = label;
  button.setAttribute('aria-label', label);
}

function updateRevealIcon() {
  updateRevealIconFor('newKey', 'toggleNewKey');
}

function updateEditRevealIcon() {
  updateRevealIconFor('editKey', 'toggleEditKey');
}

$('toggleNewKey').addEventListener('click', () => {
  const input = $('newKey');
  input.type = input.type === 'password' ? 'text' : 'password';
  updateRevealIcon();
  input.focus();
});

$('toggleEditKey').addEventListener('click', () => {
  const input = $('editKey');
  input.type = input.type === 'password' ? 'text' : 'password';
  updateEditRevealIcon();
  input.focus();
});

$('languageSelect').addEventListener('change', () => {
  localStorage.setItem(STORAGE_LANGUAGE_KEY, $('languageSelect').value);
  render();
  loadDiagnostics();
});

$('searchField').addEventListener('input', () => {
  filterText = $('searchField').value;
  renderKeyGrid();
});

$('allKeysFilter').addEventListener('click', () => {
  clientFilters.clear();
  render();
});

$('clientFilterBar').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-client]');
  if (!button) return;
  const id = button.dataset.client;
  if (clientFilters.has(id)) {
    clientFilters.clear();
  } else {
    clientFilters.clear();
    clientFilters.add(id);
  }
  render();
});

$('addButton').addEventListener('click', openAddDialog);
$('emptyAddButton').addEventListener('click', openAddDialog);
$('exportButton').addEventListener('click', exportKeysToFile);
$('importButton').addEventListener('click', () => $('importFileInput').click());
$('importFileInput').addEventListener('change', importKeysFromFile);
$('cancelAdd').addEventListener('click', () => {
  clearDraftValidation();
  stopDraftTesting();
  $('addDialog').close();
});
$('cancelEdit').addEventListener('click', () => {
  $('editDialog').close();
  editingId = null;
  clearEditValidation();
  stopEditTesting();
});
$('addDialog').addEventListener('cancel', () => {
  clearDraftValidation();
  stopDraftTesting();
});
$('editDialog').addEventListener('cancel', () => {
  editingId = null;
  clearEditValidation();
  stopEditTesting();
});

$('validateNewButton').addEventListener('click', () => {
  testDraftKey();
});

$('confirmAdd').addEventListener('click', async (event) => {
  event.preventDefault();
  const record = await addDraftKey();
  if (record) {
    $('addDialog').close();
    $('message').textContent = t('savedValidated');
  }
});

$('saveEdit').addEventListener('click', (event) => {
  event.preventDefault();
  saveEdit();
});

$('validateEditButton').addEventListener('click', () => {
  fetchEditModels();
});

$('detailClose').addEventListener('click', () => {
  $('detailDialog').close();
});

for (const id of ['newBaseUrl', 'newKey']) {
  $(id).addEventListener('input', () => clearDraftValidation({ resetModels: true }));
}
$('newModelField').addEventListener('input', () => {
  if (manualProbeRequired) clearDraftValidation();
  else syncActionControls();
});

for (const id of ['editBaseUrl', 'editKey']) {
  $(id).addEventListener('input', () => {
    clearEditValidation();
    setModelOptions($('editModelField'), [], $('editModelField').value);
  });
}

$('keyGrid').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-act]');
  if (!button) return;
  const card = button.closest('.key-card');
  const id = card?.dataset.id;
  if (!id) return;
  const action = button.dataset.act;
  if (action === 'detail') {
    const key = keys.find((item) => item.id === id);
    openDetailDialog(id, selectedClientForKey(key));
    return;
  }
  if (action === 'select-client') {
    setSelectedClientForKey(id, button.dataset.client);
    return;
  }
  if (busy) return;
  if (action === 'switch') {
    const key = keys.find((item) => item.id === id);
    switchKeyClient(id, selectedClientForKey(key));
  } else if (action === 'check') {
    const key = keys.find((item) => item.id === id);
    checkKeyClient(id, selectedClientForKey(key));
  }
  else if (action === 'edit') openEditDialog(id);
  else if (action === 'delete') deleteKey(id);
});

$('activeCard').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-copy]');
  if (!button) return;
  const active = activeKey();
  const field = button.dataset.copy;
  if (field === 'baseUrl') copyText(active?.baseUrl || codexInfo?.codexProfile?.baseUrl || '');
  else if (field === 'maskedKey') copyText(active?.maskedKey || codexInfo?.codexProfile?.maskedKey || '');
});

window.addEventListener('keydown', (event) => {
  if (!event.metaKey && !event.ctrlKey) return;
  const key = event.key.toLowerCase();
  if (key === 'k') {
    event.preventDefault();
    $('searchField').focus();
    $('searchField').select();
  } else if (key === 'n') {
    event.preventDefault();
    openAddDialog();
  }
});

async function loadDiagnostics() {
  if (!requireBridge()) return;
  codexInfo = await window.keydock.diagnostics();
  const profile = codexInfo?.codexProfile;
  if (profile?.configured) {
    $('message').textContent = t('codexConfigured', {
      maskedKey: profile.maskedKey || '-',
      baseUrl: profile.baseUrl || DEFAULT_BASE_URL,
      model: profile.model || '-'
    });
  } else if (keys.length === 0) {
    $('emptyHint').textContent = t('codexNeedsSetup');
    $('message').textContent = t('codexNeedsSetup');
  }
  render();
}

async function validateAllKeyClientsOnStartup() {
  if (!requireBridge() || keys.length === 0 || startupAutoCheckRunning) return;
  const startupClients = startupClientOptions();
  if (startupClients.length === 0) return;
  const queue = keys
    .map((key) => ({ id: key.id, clients: startupClientsForKey(key) }))
    .filter((item) => item.clients.length > 0);
  if (queue.length === 0) {
    startupClientChecks.clear();
    render();
    return;
  }
  queueStartupChecksForKeys(keys);
  startupAutoCheckRunning = true;
  updateBusyIndicator();
  render();
  await new Promise((resolve) => requestAnimationFrame(resolve));

  let checkedKeys = 0;
  let checkedClients = 0;
  let skipped = 0;
  try {
    $('message').textContent = t('startupCheckingClients', {
      keys: queue.length,
      clients: startupClients.length
    });
    for (const item of queue) {
      let checkedThisKey = false;
      for (const option of item.clients) {
        if (!startupClientChecks.has(item.id)) {
          skipped += 1;
          break;
        }
        setStartupCheckState(item.id, option.id, 'checking');
        render();
        $('message').textContent = t('checkingClient', { client: option.label });
        const probeKey = startupProbeKey(item.id, option.id);
        try {
          if (startupProbeKeys.has(probeKey)) {
            continue;
          }
          startupProbeKeys.add(probeKey);
          await window.keydock.validateKeyClient({ id: item.id, client: option.id });
          checkedClients += 1;
          checkedThisKey = true;
        } catch (error) {
          skipped += 1;
          $('message').textContent = errorText(error);
        } finally {
          setStartupCheckState(item.id, option.id, 'done');
          await refresh();
        }
      }
      if (checkedThisKey) checkedKeys += 1;
    }
    await loadDiagnostics();
    $('message').textContent = skipped > 0
      ? t('startupCheckDoneSkipped', { keys: checkedKeys, checks: checkedClients, skipped })
      : t('startupCheckDone', { keys: checkedKeys, checks: checkedClients });
  } catch (error) {
    $('message').textContent = t('startupCheckFailed', { message: errorText(error) });
  } finally {
    startupAutoCheckRunning = false;
    updateBusyIndicator();
    render();
  }
}

async function boot() {
  await refresh();
  await loadDiagnostics();
  validateAllKeyClientsOnStartup().catch((error) => {
    $('message').textContent = t('startupCheckFailed', { message: errorText(error) });
    startupAutoCheckRunning = false;
    updateBusyIndicator();
    render();
  });
}

window.addEventListener('languagechange', () => {
  if (languageMode() === 'auto') render();
});

initCombo($('newModelCombo'));
initCombo($('editModelCombo'));
document.addEventListener('click', (event) => {
  if (!event.target.closest('.combo')) closeAllCombos();
});

applyStaticText();
renderClientFilterBar();
updateRevealIcon();
updateEditRevealIcon();
syncActionControls();
$('message').textContent = t('footerMessage');
initUpdates().catch((error) => console.error(error));
boot().catch((error) => {
  $('message').textContent = errorText(error);
  setBusy(false);
});
