/* global Ultraviolet */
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
      var uvIdx = locPath.indexOf('/uv/');
      if (uvIdx !== -1) {
        return locPath.slice(0, uvIdx + 1) || '/';
      }
      var sjIdx = locPath.indexOf('/scramjet/');
      if (sjIdx !== -1) {
        return locPath.slice(0, sjIdx + 1) || '/';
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
  var xorCodec =
    typeof Ultraviolet !== 'undefined' && Ultraviolet.codec && Ultraviolet.codec.xor
      ? Ultraviolet.codec.xor
      : {
          encode: function (str) {
            if (!str) return str;
            return encodeURIComponent(
              String(str)
                .split('')
                .map(function (ch, ind) {
                  return ind % 2 ? String.fromCharCode(ch.charCodeAt(0) ^ 2) : ch;
                })
                .join('')
            );
          },
          decode: function (str) {
            if (!str) return str;
            var parts = String(str).split('?');
            var decoded = decodeURIComponent(parts[0])
              .split('')
              .map(function (ch, ind) {
                return ind % 2 ? String.fromCharCode(ch.charCodeAt(0) ^ 2) : ch;
              })
              .join('');
            return decoded + (parts.length > 1 ? '?' + parts.slice(1).join('?') : '');
          },
        };

  self.__uv$config = {
    prefix: base + 'uv/service/',
    encodeUrl: xorCodec.encode,
    decodeUrl: xorCodec.decode,
    handler: base + 'uv/uv.handler.js',
    client: base + 'uv/uv.client.js',
    bundle: base + 'uv/uv.bundle.js',
    config: base + 'uv/uv.config.js',
    sw: base + 'uv/uv.sw.js',
  };
})();
