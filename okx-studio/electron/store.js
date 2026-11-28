const fs = require('fs');
const path = require('path');

class Store {
  constructor(userDataDir) {
    this.base = userDataDir;
    this.dataDir = path.join(userDataDir, 'data');
    this.file = path.join(this.dataDir, 'store.json');
    this.bakDir = path.join(userDataDir, 'backups');
    this.data = {};
    this._timer = null;
  }

  load() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const obj = JSON.parse(raw);
      this.data = (obj && typeof obj === 'object') ? obj : {};
    } catch (e) {
      this.data = {};
    }
    return this.data;
  }

  all() {
    return this.data;
  }

  get(key) {
    return Object.prototype.hasOwnProperty.call(this.data, key) ? this.data[key] : null;
  }

  set(key, value) {
    if (value === null || value === undefined) delete this.data[key];
    else this.data[key] = value;
    this.schedule();
  }

  clear() {
    this.data = {};
    this.schedule();
  }

  schedule() {
    if (this._timer) clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      this._timer = null;
      this.flush();
    }, 250);
  }

  flush() {
    try {
      fs.mkdirSync(this.dataDir, { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data), 'utf8');
      fs.renameSync(tmp, this.file);
    } catch (e) {
      console.error('[store] flush failed:', e.message);
    }
  }

  backupDaily() {
    try {
      if (!fs.existsSync(this.file)) return null;
      fs.mkdirSync(this.bakDir, { recursive: true });
      const d = new Date();
      const name = 'store-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.json';
      const target = path.join(this.bakDir, name);
      if (fs.existsSync(target)) return target;
      fs.copyFileSync(this.file, target);
      const olds = fs.readdirSync(this.bakDir).filter(f => f.startsWith('store-')).sort();
      while (olds.length > 14) {
        const f = olds.shift();
        try { fs.unlinkSync(path.join(this.bakDir, f)); } catch (e) {}
      }
      return target;
    } catch (e) {
      console.error('[store] backup failed:', e.message);
      return null;
    }
  }
}

module.exports = Store;
