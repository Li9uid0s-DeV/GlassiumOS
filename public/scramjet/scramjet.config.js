(function () {
  function resolveBasePath() {
    try {
      if (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) {
        var p = new URL('..', document.currentScript.src).pathname;
        return p.endsWith('/') ? p : p + '/';
      }
    } catch (e) {
      // ignore
    }
    try {
      if (typeof self !== 'undefined' && self.registration && self.registration.scope) {
        var sp = new URL(self.registration.scope).pathname;
        return sp.endsWith('/') ? sp : sp + '/';
      }
    } catch (e) {
      // ignore
    }
    try {
      var locPath = (typeof self !== 'undefined' && self.location && self.location.pathname) || '/';
      var sjIdx = locPath.indexOf('/scramjet/');
      if (sjIdx !== -1) {
        return locPath.slice(0, sjIdx + 1) || '/';
      }
      var uvIdx = locPath.indexOf('/uv/');
      if (uvIdx !== -1) {
        return locPath.slice(0, uvIdx + 1) || '/';
      }
      if (locPath === '/GlassiumOS' || locPath.indexOf('/GlassiumOS/') === 0) {
        return '/GlassiumOS/';
      }
    } catch (e) {
      // ignore
    }
    return '/';
  }

  var base = resolveBasePath();

  self.__scramjet$config = {
    prefix: base + 'scramjet/service/',
    codec: {
      encode: function (url) {
        return url ? encodeURIComponent(String(url)) : '';
      },
      decode: function (url) {
        if (!url) return '';
        try {
          return decodeURIComponent(String(url));
        } catch (e) {
          return String(url);
        }
      },
    },
    encodeUrl: function (url) {
      return url ? encodeURIComponent(String(url)) : '';
    },
    decodeUrl: function (url) {
      if (!url) return '';
      try {
        return decodeURIComponent(String(url));
      } catch (e) {
        return String(url);
      }
    },
    handler: base + 'scramjet/scramjet.all.js',
    bundle: base + 'scramjet/scramjet.all.js',
    client: base + 'scramjet/scramjet.all.js',
    config: base + 'scramjet/scramjet.config.js',
    sw: base + 'scramjet/scramjet.all.js',
    worker: base + 'scramjet/scramjet.all.js',
    codecs: base + 'scramjet/scramjet.sync.js',
    files: {
      wasm: base + 'scramjet/scramjet.wasm.wasm',
      all: base + 'scramjet/scramjet.all.js',
      sync: base + 'scramjet/scramjet.sync.js',
    },
  };
})();
