'use strict';

// Api — HTTP client to send requests to the server
const Api = (() => {
  const BASE = '/api/files';
  async function request(url, options) {
    const res = await fetch(url, options || {});
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(body.error || 'Request failed (' + res.status + ')');
    }
    const text = await res.text();
    return text ? JSON.parse(text) : {};
  }

  function browse(path) {
    return request(BASE + '/browse?path=' + encodeURLString(path || ''));
  }

  function search(query, basePath) {
    return request(BASE + '/search?q=' + encodeURLString(query) + '&path=' + encodeURLString(basePath || ''));
  }

  function downloadUrl(path) {
    return BASE + '/download?path=' + encodeURLString(path);
  }

  function upload(files, path) {
    var fd = new FormData();
    for (var i = 0; i < files.length; i++) {
      fd.append('files', files[i]);
    }
    return request(BASE + '/upload?path=' + encodeURLString(path || ''), {
      method: 'POST',
      body: fd
    });
  }

  function deleteEntry(path) {
    return request(BASE + '?path=' + encodeURLString(path), { method: 'DELETE' });
  }

  function move(sourcePath, destinationPath) {
    return request(BASE + '/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourcePath: sourcePath, destinationPath: destinationPath })
    });
  }

  function copy(sourcePath, destinationPath) {
    return request(BASE + '/copy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourcePath: sourcePath, destinationPath: destinationPath })
    });
  }

  function mkdir(folderName, parentPath) {
    return request(
      BASE + '/mkdir?path=' + encodeURLString(parentPath || '') + '&name=' + encodeURLString(folderName),
      { method: 'POST' }
    );
  }

  function encodeURLString(s) { return encodeURIComponent(s); }

  return { browse, search, downloadUrl, upload, deleteEntry, move, copy, mkdir, encodeURLString };
})();

// Router — URL hash state management
const Router = (() => {
  var listeners = [];

  function parse() {
    var hash = window.location.hash.slice(1) || '/';  // strip leading '#'
    var parts = hash.split('?');
    var rawPath = parts[0].replace(/^\//, '');         // strip leading '/'
    var params = new URLSearchParams(parts[1] || '');
    return {
      path: decodeURIComponent(rawPath),
      query: params.get('q') || ''
    };
  }

  // Navigates to a path (with optional search query) by updating the hash.
  function navigate(path, query) {
    var qs = (query && query.trim()) ? '?q=' + encodeURIComponent(query.trim()) : '';
    window.location.hash = '/' + encodeURIComponent(path || '') + qs;
  }

  function onChange(fn) {
    listeners.push(fn);
  }

  window.addEventListener('hashchange', function () {
    var state = parse();
    listeners.forEach(function (fn) { fn(state); });
  });

  return { parse, navigate, onChange };
})();


// ThemeManager — persists and applies the active UI theme
const ThemeManager = (() => {
  var STORAGE_KEY = 'fd-theme';
  var VALID = ['default-theme', 'rose-theme', 'ocean-theme'];
  var NAMES = { 'default-theme': 'Default', 'rose-theme': 'Rose', 'ocean-theme': 'Ocean' };
  var _current = localStorage.getItem(STORAGE_KEY) || 'default-theme';

  function apply(theme) {
    if (VALID.indexOf(theme) === -1) theme = 'default-theme';
    _current = theme;
    document.body.setAttribute('data-theme', theme);
    localStorage.setItem(STORAGE_KEY, theme);

    document.querySelectorAll('.theme-opt').forEach(function (btn) {
      btn.classList.toggle('theme-opt--active', btn.dataset.theme === theme);
    });

    document.querySelectorAll('.fb-theme-label').forEach(function (el) {
      el.textContent = NAMES[theme] || theme;
    });
  }

  apply(_current);

  return {
    apply:   apply,
    current: function () { return _current; },
    name:    function () { return NAMES[_current] || _current; }
  };
})();


// Utility helpers
function formatSize(bytes) {
  if (bytes == null) return '—';
  var units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  var i = 0;
  var v = bytes;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return (i === 0 ? v.toFixed(0) : v.toFixed(1)) + ' ' + units[i];
}

function formatDate(iso) {
  return new Date(iso).toLocaleString();
}

// Maps a file entry to a Font Awesome icon HTML string.
function fileIcon(entry) {
  if (entry.type === 'directory') return getIconClass('folder', 'icon-folder');

  var icons = {
    pdf:  'file-pdf',
    doc:  'file-word',  docx: 'file-word',
    xls:  'file-excel', xlsx: 'file-excel', csv: 'file-excel',
    txt:  'file-lines', md:   'file-lines',
    js:   'file-code', ts:   'file-code', py:   'file-code',
    cs:   'file-code', java: 'file-code', go:   'file-code',
    rb:   'file-code', rs:   'file-code', html: 'file-code',
    htm:  'file-code', css:  'file-code', json: 'file-code',
    xml:  'file-code', yaml: 'file-code', yml:  'file-code', toml: 'file-code',
    jpg:  'file-image', jpeg: 'file-image', png: 'file-image',
    gif:  'file-image', svg:  'file-image', webp: 'file-image',
    mp4:  'file-video', mov:  'file-video', avi: 'file-video', mkv: 'file-video',
    mp3:  'file-audio', wav:  'file-audio', flac: 'file-audio', ogg: 'file-audio',
    zip:  'file-zipper', tar: 'file-zipper', gz:  'file-zipper',
    rar:  'file-zipper', '7z': 'file-zipper',
    exe:  'gear', sh: 'gear', bat: 'gear', ps1: 'gear'
  };

  var iconName = icons[(entry.extension || '').toLowerCase()] || 'file';
  return getIconClass(iconName, 'icon-file');
}

// Used for the search box so we don't fire an API request on every keystroke.
function debounce(fn, delay) {
  var timer;
  return function () {
    var args = arguments;
    clearTimeout(timer);
    timer = setTimeout(function () { fn.apply(null, args); }, delay);
  };
}

// Returns the parent path
function parentPath(path) {
  var parts = (path || '').split('/').filter(Boolean);
  parts.pop();
  return parts.join('/');
}

function escHtml(str) {
  return String(str).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

// Returns a Font Awesome <i> tag HTML string for the given icon name.
function getIconClass(name, extraClass) {
  var cls = 'fa-solid fa-' + name + (extraClass ? ' ' + extraClass : '');
  return '<i class="' + cls + '" aria-hidden="true"></i>';
}

// ContextMenu — right-click floating menu
const ContextMenu = (() => {
  var el = null;
  var pendingCallback = null;

  function ensureCreated() {
    if (el) return;
    el = document.createElement('div');
    el.id = 'ctx-menu';
    el.setAttribute('role', 'menu');
    document.body.appendChild(el);
    document.addEventListener('click', function (e) {
      if (el && !el.contains(e.target)) hide();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') hide();
    });
  }

  function show(entry, x, y, actionCallback) {
    ensureCreated();
    pendingCallback = actionCallback;

    var isFile = entry.type === 'file';
    var items = [
      isFile ? { id: 'download', label: getIconClass('download')      + ' Download' } : null,
      { id: 'rename',            label: getIconClass('pen')            + ' Rename' },
      { id: 'move',              label: getIconClass('folder-open')    + ' Move to…' },
      { id: 'copy',              label: getIconClass('copy')           + ' Copy to…' },
      { id: 'delete',            label: getIconClass('trash')          + ' Delete', danger: true }
    ].filter(Boolean);

    el.innerHTML = items.map(function (item) {
      return '<button class="ctx-item' + (item.danger ? ' danger' : '') + '" ' +
             'data-action="' + item.id + '" role="menuitem">' + item.label + '</button>';
    }).join('');

    el.querySelectorAll('.ctx-item').forEach(function (btn) {
      btn.addEventListener('click', function () {
        hide();
        if (pendingCallback) pendingCallback(btn.dataset.action, entry);
      });
    });

    el.style.visibility = 'hidden';
    el.style.display = 'block';
    var rect = el.getBoundingClientRect();
    el.style.left = Math.min(x, window.innerWidth  - rect.width  - 8) + 'px';
    el.style.top  = Math.min(y, window.innerHeight - rect.height - 8) + 'px';
    el.style.visibility = 'visible';
  }

  function hide() {
    if (el) el.style.display = 'none';
  }

  return { show, hide };
})();


// ModalDialog — themed confirm and prompt dialogs
const ModalDialog = (() => {
  var overlay   = null;
  var panel     = null;
  var _cleanup  = null;

  function ensureCreated() {
    if (overlay) return;

    overlay = document.createElement('div');
    overlay.className = 'md-overlay';
    overlay.setAttribute('aria-hidden', 'true');

    panel = document.createElement('div');
    panel.className = 'md-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');

    panel.innerHTML =
      '<div class="md-header">' +
        '<span class="md-icon-wrap"></span>' +
        '<span class="md-title"></span>' +
      '</div>' +
      '<div class="md-body">' +
        '<p class="md-message"></p>' +
        '<input class="md-input" type="text" autocomplete="off" />' +
      '</div>' +
      '<div class="md-footer">' +
        '<button class="md-btn md-btn-cancel">Cancel</button>' +
        '<button class="md-btn md-btn-action">OK</button>' +
      '</div>';

    overlay.appendChild(panel);
    document.body.appendChild(overlay);
  }

  function open(opts) {
    ensureCreated();

    panel.querySelector('.md-icon-wrap').innerHTML = opts.icon || '';
    panel.querySelector('.md-title').textContent   = opts.title || '';

    var msgEl = panel.querySelector('.md-message');
    msgEl.textContent = opts.message || '';
    msgEl.style.display = opts.message ? 'block' : 'none';

    var inputEl = panel.querySelector('.md-input');
    if (opts.hasInput) {
      inputEl.style.display    = 'block';
      inputEl.placeholder      = opts.placeholder  || '';
      inputEl.value            = opts.defaultValue || '';
      panel.setAttribute('aria-labelledby', '');
    } else {
      inputEl.style.display = 'none';
      inputEl.value         = '';
    }

    var actionBtn = panel.querySelector('.md-btn-action');
    actionBtn.textContent = opts.confirmText || 'OK';
    actionBtn.className   = 'md-btn md-btn-action' + (opts.danger ? ' danger' : '');

    overlay.setAttribute('aria-hidden', 'false');
    overlay.style.display = 'flex';

    // Focus the right element after animation
    requestAnimationFrame(function () {
      if (opts.hasInput) {
        inputEl.focus();
        inputEl.select();
      } else {
        actionBtn.focus();
      }
    });

    function close() {
      overlay.style.display = 'none';
      overlay.setAttribute('aria-hidden', 'true');
      if (_cleanup) { _cleanup(); _cleanup = null; }
    }

    function handleConfirm() {
      close();
      if (opts.onConfirm) {
        opts.onConfirm(opts.hasInput ? inputEl.value : true);
      }
    }

    function handleCancel() {
      close();
      if (opts.onCancel) opts.onCancel();
    }

    function handleKey(e) {
      if (e.key === 'Escape') { e.stopPropagation(); handleCancel(); }
      if (e.key === 'Enter')  { e.stopPropagation(); handleConfirm(); }
    }

    function handleBackdrop(e) {
      if (e.target === overlay) handleCancel();
    }

    actionBtn.addEventListener('click', handleConfirm);
    panel.querySelector('.md-btn-cancel').addEventListener('click', handleCancel);
    overlay.addEventListener('keydown', handleKey);
    overlay.addEventListener('click',   handleBackdrop);

    _cleanup = function () {
      actionBtn.removeEventListener('click', handleConfirm);
      panel.querySelector('.md-btn-cancel').removeEventListener('click', handleCancel);
      overlay.removeEventListener('keydown', handleKey);
      overlay.removeEventListener('click',   handleBackdrop);
    };
  }

  // Shows a themed confirmation dialog
  function confirm(title, message, confirmText, danger, onConfirm) {
    var icon = danger
      ? getIconClass('triangle-exclamation', 'md-icon-danger')
      : getIconClass('circle-question',      'md-icon-info');

    open({
      title:       title,
      message:     message,
      icon:        icon,
      confirmText: confirmText || 'Confirm',
      danger:      danger,
      hasInput:    false,
      onConfirm:   onConfirm
    });
  }

  // Shows a themed text-input prompt.
  function prompt(title, placeholder, defaultValue, confirmText, onConfirm) {
    open({
      title:        title,
      placeholder:  placeholder  || '',
      defaultValue: defaultValue || '',
      confirmText:  confirmText  || 'OK',
      hasInput:     true,
      onConfirm: function (val) {
        var trimmed = (val || '').trim();
        if (trimmed && onConfirm) onConfirm(trimmed);
      }
    });
  }

  return { confirm, prompt };
})();

// FolderPicker — visual folder-selection panel for move and copy

function FolderPicker() {
  this.panel       = null;
  this.currentPath = '';
  this._onConfirm  = null;
  this._buildDom();
}

FolderPicker.prototype._buildDom = function () {
  this.panel = document.createElement('div');
  this.panel.className = 'fp-overlay';
  this.panel.innerHTML =
    '<div class="fp-panel">' +
      '<div class="fp-header">' +
        '<span class="fp-title"></span>' +
        '<button class="fp-cancel" aria-label="Cancel">' + getIconClass('xmark') + '</button>' +
      '</div>' +
      '<nav class="fp-breadcrumbs" aria-label="Folder navigation"></nav>' +
      '<ul class="fp-list" aria-label="Folders"></ul>' +
      '<div class="fp-loading" style="display:none">Loading…</div>' +
      '<div class="fp-footer">' +
        '<span class="fp-current-label">Destination: <strong class="fp-current-path">/ root</strong></span>' +
        '<button class="fp-confirm">' + getIconClass('check') + ' Select</button>' +
      '</div>' +
    '</div>';

  document.body.appendChild(this.panel);
  this.panel.style.display = 'none';

  var self = this;

  this.panel.querySelector('.fp-cancel').addEventListener('click', function () {
    self.close();
  });

  this.panel.addEventListener('click', function (e) {
    if (e.target === self.panel) self.close();
  });

  this.panel.querySelector('.fp-confirm').addEventListener('click', function () {
    if (self._onConfirm) self._onConfirm(self.currentPath);
    self.close();
  });
};

FolderPicker.prototype.open = function (title, startPath, onConfirm) {
  this._onConfirm = onConfirm;
  this.panel.querySelector('.fp-title').textContent = title;
  this.panel.style.display = 'flex';
  this._navigate(startPath || '');
};

FolderPicker.prototype.close = function () {
  this.panel.style.display = 'none';
};

// Navigates to a path inside the picker
FolderPicker.prototype._navigate = function (path) {
  var self = this;
  this.currentPath = path;
  this._setLoading(true);

  // Update the footer label to show where the item will land
  this.panel.querySelector('.fp-current-path').textContent = path || '/ (root)';
  this._renderBreadcrumbs(path);

  Api.browse(path).then(function (data) {
    // We only want folders displayed
    var folders = data.entries.filter(function (e) { return e.type === 'directory'; });
    self._renderFolders(folders);
  }).catch(function () {
    self.panel.querySelector('.fp-list').innerHTML =
      '<li class="fp-error">' + getIconClass('triangle-exclamation') + ' Could not load folders</li>';
  }).finally(function () {
    self._setLoading(false);
  });
};

FolderPicker.prototype._renderBreadcrumbs = function (path) {
  var self = this;
  var nav   = this.panel.querySelector('.fp-breadcrumbs');
  var parts = (path || '').split('/').filter(Boolean);

  var html = '<button class="fp-bc-btn" data-path="">' + getIconClass('house') + ' Root</button>';
  var acc  = '';
  for (var i = 0; i < parts.length; i++) {
    acc += (acc ? '/' : '') + parts[i];
    html += '<span class="fp-bc-sep">' + getIconClass('chevron-right') + '</span>' +
            '<button class="fp-bc-btn" data-path="' + escHtml(acc) + '">' + escHtml(parts[i]) + '</button>';
  }

  nav.innerHTML = html;
  nav.querySelectorAll('.fp-bc-btn').forEach(function (btn) {
    btn.addEventListener('click', function () { self._navigate(btn.dataset.path); });
  });
};

FolderPicker.prototype._renderFolders = function (folders) {
  var self = this;
  var list = this.panel.querySelector('.fp-list');

  if (folders.length === 0) {
    list.innerHTML = '<li class="fp-empty">No subfolders in this directory</li>';
    return;
  }

  var html = '';
  for (var i = 0; i < folders.length; i++) {
    var f = folders[i];
    html += '<li class="fp-folder" data-path="' + escHtml(f.relativePath) + '">' +
              getIconClass('folder', 'icon-folder') +
              '<span class="fp-folder-name">' + escHtml(f.name) + '</span>' +
              getIconClass('chevron-right', 'fp-folder-arrow') +
            '</li>';
  }
  list.innerHTML = html;

  list.querySelectorAll('.fp-folder').forEach(function (li) {
    li.addEventListener('click', function () { self._navigate(li.dataset.path); });
  });
};

FolderPicker.prototype._setLoading = function (on) {
  this.panel.querySelector('.fp-loading').style.display = on ? 'block' : 'none';
  this.panel.querySelector('.fp-list').style.opacity    = on ? '0.3'   : '1';
};


// FileBrowserDialog — main UI component
function FileBrowserDialog() {
  this.dialog      = null;
  this.currentPath = '';
  this.entries     = [];
  this.stats       = null;
  this.sortCol     = 'name';
  this.sortAsc     = true;
  this.isSearch    = false;
  this.showDialog    = false;
  this._folderPicker = new FolderPicker();

  this._buildDom();
  this._bindRouterEvents();
}

FileBrowserDialog.prototype._buildDom = function () {
  this.dialog = document.createElement('dialog');
  this.dialog.className = 'fb-dialog';
  this.dialog.innerHTML =
    '<div class="fb-header">' +
      '<span class="fb-title">' + getIconClass('folder-open') + ' File Browser</span>' +
      '<div class="fb-theme-wrap">' +
        '<button class="fb-theme-toggle" title="Change theme" aria-label="Change theme">' + getIconClass('palette') + '<span class="fb-theme-label"></span></button>' +
        '<div class="fb-theme-menu">' +
          '<button class="theme-opt" data-theme="default-theme"><span class="t-dot default-theme"></span> Default</button>' +
          '<button class="theme-opt" data-theme="rose-theme"><span class="t-dot rose-theme"></span> Rose</button>' +
          '<button class="theme-opt" data-theme="ocean-theme"><span class="t-dot ocean-theme"></span> Ocean</button>' +
        '</div>' +
      '</div>' +
      '<button class="fb-close" aria-label="Close">' + getIconClass('xmark') + '</button>' +
    '</div>' +
    '<div class="fb-toolbar">' +
      '<nav class="fb-breadcrumbs" aria-label="Path navigation"></nav>' +
      '<div class="fb-search-wrap">' +
        '<input class="fb-search" type="search" placeholder="Search files…" aria-label="Search files" />' +
      '</div>' +
      '<button class="fb-new-folder-btn" title="Create a new folder in the current directory">' + getIconClass('folder-plus') + ' New Folder</button>' +
      '<button class="fb-upload-btn" title="Upload files to current directory">' + getIconClass('upload') + ' Upload</button>' +
      '<input class="fb-upload-input" type="file" multiple style="display:none" />' +
    '</div>' +
    '<div class="fb-stats" aria-live="polite"></div>' +
    '<div class="fb-content">' +
      '<div class="fb-drop-overlay" aria-hidden="true">' + getIconClass('cloud-arrow-up') + ' Drop files here to upload</div>' +
      '<div class="fb-list-header" role="row">' +
        '<span class="fbc-icon"></span>' +
        '<span class="fbc-name  sortable" data-col="name">Name</span>' +
        '<span class="fbc-size  sortable" data-col="size">Size</span>' +
        '<span class="fbc-date  sortable" data-col="modified">Modified</span>' +
        '<span class="fbc-type  sortable" data-col="type">Type</span>' +
      '</div>' +
      '<ul class="fb-list" role="listbox" aria-label="Directory contents"></ul>' +
      '<div class="fb-empty"  style="display:none">No items found.</div>' +
      '<div class="fb-loading" style="display:none">Loading…</div>' +
    '</div>';

  document.body.appendChild(this.dialog);

  var themeLabel = this.dialog.querySelector('.fb-theme-label');
  if (themeLabel) themeLabel.textContent = ThemeManager.name();

  this.dialog.style.display = 'none';

  this._bindDomEvents();
};

// Wires all event listeners
FileBrowserDialog.prototype._bindDomEvents = function () {
  var self = this;
  var d = this.dialog;

  // Theme dropdown — toggle the menu open/close on palette icon click
  var themeToggle = d.querySelector('.fb-theme-toggle');
  var themeMenu   = d.querySelector('.fb-theme-menu');
  themeToggle.addEventListener('click', function (e) {
    e.stopPropagation(); 
    themeMenu.classList.toggle('open');
  });
  d.addEventListener('click', function () { themeMenu.classList.remove('open'); });

  d.querySelector('.fb-close').addEventListener('click', function () {
    self._setVisible(false);
  });

  // Close when clicking the backdrop
  d.addEventListener('click', function (e) {
    if (e.target === d) {
      self._setVisible(false);
    }
  });

  // Sorting columns
  d.querySelectorAll('.sortable').forEach(function (th) {
    th.addEventListener('click', function () {
      if (self.sortCol === th.dataset.col) {
        self.sortAsc = !self.sortAsc;
      } else {
        self.sortCol = th.dataset.col;
        self.sortAsc = true;
      }
      self._renderList(self._lastQuery || '');
      self._updateSortIndicators();
    });
  });

  // Search input
  var searchInput = d.querySelector('.fb-search');
  var doSearch = debounce(function (val) {
    Router.navigate(self.currentPath, val.trim());
  }, 200);
  searchInput.addEventListener('input', function (e) { doSearch(e.target.value); });

  searchInput.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && searchInput.value) {
      e.stopPropagation();
      searchInput.value = '';
      Router.navigate(self.currentPath, '');
    }
  });

  d.querySelector('.fb-new-folder-btn').addEventListener('click', function () {
    ModalDialog.prompt(
      'New Folder',
      'Folder name',
      '',
      'Create',
      function (name) {
        Api.mkdir(name, self.currentPath).then(function () {
          self._showToast('Created folder "' + name + '"');
          self._browse(self.currentPath);
        }).catch(function (err) {
          self._showToast('Could not create folder: ' + err.message, 'error');
        });
      }
    );
  });

  // Upload button
  var uploadBtn   = d.querySelector('.fb-upload-btn');
  var uploadInput = d.querySelector('.fb-upload-input');
  uploadBtn.addEventListener('click', function () { uploadInput.click(); });
  uploadInput.addEventListener('change', function (e) {
    if (e.target.files.length) self._upload(e.target.files);
    uploadInput.value = '';  // reset so the same file can be re-uploaded
  });

  // Drag-and-drop upload
  var content     = d.querySelector('.fb-content');
  var dropOverlay = d.querySelector('.fb-drop-overlay');

  content.addEventListener('dragenter', function (e) {
    e.preventDefault();
    dropOverlay.classList.add('active');
  });
  content.addEventListener('dragleave', function (e) {
    if (!content.contains(e.relatedTarget)) dropOverlay.classList.remove('active');
  });
  content.addEventListener('dragover',  function (e) { e.preventDefault(); });
  content.addEventListener('drop', function (e) {
    e.preventDefault();
    dropOverlay.classList.remove('active');
    if (e.dataTransfer.files.length) self._upload(e.dataTransfer.files);
  });
};

// Subscribes to URL changes
FileBrowserDialog.prototype._bindRouterEvents = function () {
  var self = this;
  Router.onChange(function (state) {
    self.currentPath = state.path;
    var searchInput  = self.dialog.querySelector('.fb-search');
    if (searchInput) searchInput.value = state.query;

    if (!self.showDialog) self._setVisible(true);

    if (state.query) {
      self._runSearch(state.query);
    } else {
      self._browse(state.path);
    }
  });
};

FileBrowserDialog.prototype._setVisible = function (visible) {
  this.showDialog = visible;
  this.dialog.style.display = visible ? 'flex' : 'none';
};

FileBrowserDialog.prototype.open = function () {
  this._setVisible(true);

  if (!window.location.hash || window.location.hash === '#') {
    Router.navigate('');  // sets '#/' → hashchange → _bindRouterEvents loads root
    return;
  }

  var state = Router.parse();
  this.currentPath = state.path;
  var searchInput = this.dialog.querySelector('.fb-search');
  if (searchInput) searchInput.value = state.query;

  if (state.query) {
    this._runSearch(state.query);
  } else {
    this._browse(state.path);
  }
};

// Data loading
FileBrowserDialog.prototype._browse = function (path) {
  var self = this;
  this.isSearch     = false;
  this._lastQuery   = '';
  this._searchSeq   = 0
  this._setLoading(true);

  Api.browse(path).then(function (data) {
    self.entries     = data.entries;
    self.stats       = data.stats;
    self._renderBreadcrumbs(data.path);
    self._renderStats();
    self._renderList('');
  }).catch(function (err) {
    self._showError(err.message);
  }).finally(function () {
    self._setLoading(false);
  });
};

FileBrowserDialog.prototype._runSearch = function (query) {
  var self = this;
  this.isSearch   = true;
  this._lastQuery = query;
  this._setLoading(true);

  // Stamp this request so responses from older in-flight requests can be discarded
  var seq = (this._searchSeq = (this._searchSeq || 0) + 1);

  Api.search(query, this.currentPath).then(function (data) {
    if (seq !== self._searchSeq) return;  // stale response — discard
    self.entries = data.results;
    self.stats   = null;
    self._renderBreadcrumbs(self.currentPath);
    self._renderStats(data.results.length);
    self._renderList(query);
  }).catch(function (err) {
    if (seq !== self._searchSeq) return;
    self._showError(err.message);
  }).finally(function () {
    if (seq !== self._searchSeq) return;
    self._setLoading(false);
  });
};

FileBrowserDialog.prototype._upload = function (files) {
  var self = this;
  Api.upload(files, this.currentPath).then(function (data) {
    self._showToast('Uploaded ' + data.saved.length + ' file(s)');
    self._browse(self.currentPath);
  }).catch(function (err) {
    self._showToast('Upload failed: ' + err.message, 'error');
  });
};

// Rendering
FileBrowserDialog.prototype._renderBreadcrumbs = function (path) {
  var nav   = this.dialog.querySelector('.fb-breadcrumbs');
  var parts = (path || '').split('/').filter(Boolean);

  var html  = '<button class="bc-btn" data-path="">' + getIconClass('house') + ' Home</button>';
  var acc   = '';
  for (var i = 0; i < parts.length; i++) {
    acc += (acc ? '/' : '') + parts[i];
    html += '<span class="bc-sep" aria-hidden="true">' + getIconClass('chevron-right') + '</span>' +
            '<button class="bc-btn" data-path="' + escHtml(acc) + '">' + escHtml(parts[i]) + '</button>';
  }

  nav.innerHTML = html;
  nav.querySelectorAll('.bc-btn').forEach(function (btn) {
    btn.addEventListener('click', function () { Router.navigate(btn.dataset.path); });
  });
};

// Renders the folder/file counts, total size and result count
FileBrowserDialog.prototype._renderStats = function (searchCount) {
  var el = this.dialog.querySelector('.fb-stats');
  if (this.isSearch) {
    el.innerHTML = '<span class="stat-item">' + getIconClass('magnifying-glass') + ' <strong>' + (searchCount || 0) +
                   '</strong> result' + ((searchCount || 0) !== 1 ? 's' : '') + '</span>';
    return;
  }
  if (!this.stats) { el.innerHTML = ''; return; }
  el.innerHTML =
    '<span class="stat-item">' + getIconClass('folder') + ' <strong>' + this.stats.totalFolders +
    '</strong> folder' + (this.stats.totalFolders !== 1 ? 's' : '') + '</span>' +
    '<span class="stat-sep">·</span>' +
    '<span class="stat-item">' + getIconClass('file') + ' <strong>' + this.stats.totalFiles +
    '</strong> file' + (this.stats.totalFiles !== 1 ? 's' : '') + '</span>' +
    '<span class="stat-sep">·</span>' +
    '<span class="stat-item">' + getIconClass('hard-drive') + ' <strong>' + formatSize(this.stats.totalSize) + '</strong></span>';
};

FileBrowserDialog.prototype._renderList = function (highlightQuery) {
  var self  = this;
  var list  = this.dialog.querySelector('.fb-list');
  var empty = this.dialog.querySelector('.fb-empty');

  if (!this.entries || this.entries.length === 0) {
    list.innerHTML = '';
    empty.style.display = 'block';
    return;
  }
  empty.style.display = 'none';

  var col = this.sortCol;
  var asc = this.sortAsc;

  var sorted = this.entries.slice().sort(function (a, b) {
    // Directories always come first
    if (a.type !== b.type) {
      if (a.type === 'directory') {
        return -1;
      } else {
        return 1;
      }
    }

    var av, bv;
    switch (col) {
      case 'size':
        av = a.size != null ? a.size : -1;
        bv = b.size != null ? b.size : -1;
        break;
      case 'modified':
        av = a.modified;
        bv = b.modified;
        break;
      case 'type':
        av = (a.extension || '').toLowerCase();
        bv = (b.extension || '').toLowerCase();
        break;
      default:
        av = a.name.toLowerCase();
        bv = b.name.toLowerCase();
    }

    var cmp;
    switch (true) {
      case av < bv:
        cmp = -1;
        break;
      case av > bv:
        cmp = 1;
        break;
      default:
        cmp = 0;
    }
    return asc ? cmp : -cmp;
  });

  var html = '';
  for (var i = 0; i < sorted.length; i++) {
    html += self._entryHtml(sorted[i], highlightQuery);
  }
  list.innerHTML = html;

  // Bind per-row events after the HTML is in the DOM
  list.querySelectorAll('.fb-entry').forEach(function (li) {
    var path  = li.dataset.path;
    var entry = self.entries.find(function (e) { return e.relativePath === path; });
    if (!entry) return;

    li.addEventListener('click',       function () { self._handleEntryClick(entry); });
    li.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      ContextMenu.show(entry, e.clientX, e.clientY, function (action, ent) {
        self._handleContextAction(action, ent);
      });
    });
  });
};

// Builds the HTML string for one file/directory row.
FileBrowserDialog.prototype._entryHtml = function (entry, highlightQuery) {
  var displayName = highlightQuery
    ? this._highlight(entry.name, highlightQuery)
    : escHtml(entry.name);

  var size = entry.type === 'file' ? formatSize(entry.size) : '—';
  var type = entry.type === 'directory'
    ? 'Folder'
    : ((entry.extension || 'file').toUpperCase());

  return '<li class="fb-entry ' + entry.type + '" ' +
         'data-path="'  + escHtml(entry.relativePath) + '" ' +
         'data-type="'  + entry.type + '" ' +
         'role="option" tabindex="0" ' +
         'title="'      + escHtml(entry.relativePath) + '">' +
           '<span class="fbc-icon">'  + fileIcon(entry)     + '</span>' +
           '<span class="fbc-name">'  + displayName          + '</span>' +
           '<span class="fbc-size">'  + size                 + '</span>' +
           '<span class="fbc-date">'  + formatDate(entry.modified) + '</span>' +
           '<span class="fbc-type">'  + type                 + '</span>' +
         '</li>';
};

// Wraps each occurrence of query in a <mark> tag
FileBrowserDialog.prototype._highlight = function (name, query) {
  var escaped = escHtml(name);
  var escapedQ = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return escaped.replace(new RegExp('(' + escapedQ + ')', 'gi'), '<mark>$1</mark>');
};

FileBrowserDialog.prototype._updateSortIndicators = function () {
  var self = this;
  this.dialog.querySelectorAll('.sortable').forEach(function (th) {
    th.classList.toggle('sort-active', th.dataset.col === self.sortCol);
    th.dataset.dir = (th.dataset.col === self.sortCol) ? (self.sortAsc ? 'asc' : 'desc') : '';
  });
};

// Event handlers
FileBrowserDialog.prototype._handleEntryClick = function (entry) {
  if (entry.type === 'directory') {
    Router.navigate(entry.relativePath);
  } else {
    var a = document.createElement('a');
    a.href     = Api.downloadUrl(entry.relativePath);
    a.download = entry.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
};

// Dispatches context-menu actions
FileBrowserDialog.prototype._handleContextAction = function (action, entry) {
  var self = this;

  if (action === 'download') {
    self._handleEntryClick(entry);
    return;
  }

  if (action === 'delete') {
    ModalDialog.confirm(
      'Delete ' + (entry.type === 'directory' ? 'folder' : 'file') + '?',
      'Delete "' + entry.name + '"? This cannot be undone.',
      'Delete',
      true,
      function () {
        Api.deleteEntry(entry.relativePath).then(function () {
          self._showToast('Deleted "' + entry.name + '"');
          self._browse(self.currentPath);
        }).catch(function (err) {
          self._showToast('Delete failed: ' + err.message, 'error');
        });
      }
    );
    return;
  }

  if (action === 'rename') {
    ModalDialog.prompt(
      'Rename',
      'New name',
      entry.name,
      'Rename',
      function (newName) {
        if (newName === entry.name) return;
        var dest = parentPath(entry.relativePath) + '/' + newName;
        Api.move(entry.relativePath, dest).then(function () {
          self._showToast('Renamed to "' + newName + '"');
          self._browse(self.currentPath);
        }).catch(function (err) {
          self._showToast('Rename failed: ' + err.message, 'error');
        });
      }
    );
    return;
  }

  if (action === 'move') {
    self._folderPicker.open(
      'Move "' + entry.name + '" to:',
      parentPath(entry.relativePath),
      function (destFolder) {
        var destPath = (destFolder ? destFolder + '/' : '') + entry.name;
        Api.move(entry.relativePath, destPath).then(function () {
          self._showToast('Moved "' + entry.name + '"');
          self._browse(self.currentPath);
        }).catch(function (err) {
          self._showToast('Move failed: ' + err.message, 'error');
        });
      }
    );
    return;
  }

  if (action === 'copy') {
    self._folderPicker.open(
      'Copy "' + entry.name + '" to:',
      parentPath(entry.relativePath),
      function (destFolder) {
        var destPath = (destFolder ? destFolder + '/' : '') + entry.name;
        Api.copy(entry.relativePath, destPath).then(function (data) {
          var actualName = (data.destinationPath || destPath).split('/').pop();
          var label = actualName !== entry.name
            ? 'Copied as "' + actualName + '"'
            : 'Copied "' + entry.name + '"';
          self._showToast(label);
          self._browse(self.currentPath);
        }).catch(function (err) {
          self._showToast('Copy failed: ' + err.message, 'error');
        });
      }
    );
  }
};

// Notifications
FileBrowserDialog.prototype._showToast = function (message, type) {
  var toast = document.createElement('div');
  toast.className = 'fb-toast' + (type === 'error' ? ' error' : '');
  toast.textContent = message;
  document.body.appendChild(toast);

  requestAnimationFrame(function () {
    requestAnimationFrame(function () { toast.classList.add('visible'); });
  });

  setTimeout(function () {
    toast.classList.remove('visible');
    toast.addEventListener('transitionend', function () {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    });
  }, 3000);
};

FileBrowserDialog.prototype._showError = function (message) {
  var list = this.dialog.querySelector('.fb-list');
  list.innerHTML = '<li class="fb-error-row">' + getIconClass('triangle-exclamation') + ' ' + escHtml(message) + '</li>';
  this.dialog.querySelector('.fb-empty').style.display = 'none';
};

FileBrowserDialog.prototype._setLoading = function (on) {
  this.dialog.querySelector('.fb-loading').style.display = on ? 'block' : 'none';
  this.dialog.querySelector('.fb-list').style.opacity = on ? '0.4' : '1';
};

// Initialize the file browser dialog
document.addEventListener('DOMContentLoaded', function () {
  var browser = new FileBrowserDialog();

  // Deep-link: auto-open if the page was loaded with a hash already in the URL.
  if (window.location.hash && window.location.hash !== '#') {
    browser.open();
  }

  document.querySelectorAll('[data-open-browser]').forEach(function (el) {
    el.addEventListener('click', function () { browser.open(); });
  });

  document.querySelectorAll('.theme-opt').forEach(function (btn) {
    btn.addEventListener('click', function () { ThemeManager.apply(btn.dataset.theme); });
  });

  // Re-apply the current theme from local storage
  ThemeManager.apply(ThemeManager.current());
});
