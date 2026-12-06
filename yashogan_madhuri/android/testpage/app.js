/* Bridge test page for the Android host. Classic script, ES5 only, so it runs on old WebViews too. */
(function () {
  'use strict';

  var bridge = window.AndroidBridge;
  var logList = document.getElementById('log');
  var sheet = document.getElementById('sheet');
  var canvas = document.getElementById('card');
  var lotus = new Image();
  var lotusReady = false;
  lotus.onload = function () { lotusReady = true; };
  lotus.src = 'img/lotus.png';

  function log(text) {
    var li = document.createElement('li');
    li.textContent = new Date().toLocaleTimeString() + '  ' + text;
    logList.insertBefore(li, logList.firstChild);
  }

  // Called by the host after shareText / shareImage / saveImage / copyText.
  window.onAndroidResult = function (action, ok, message) {
    log('onAndroidResult(' + action + ', ' + ok + ', "' + message + '")');
  };

  // Called by the host on system back: true = consumed.
  window.onAndroidBack = function () {
    if (!sheet.hidden) {
      sheet.hidden = true;
      log('back: closed the sheet');
      return true;
    }
    if (location.hash) {
      history.back();
      log('back: went back from ' + location.hash);
      return true;
    }
    log('back: nothing to close; the app may leave');
    return false;
  };

  function call(name) {
    var args = Array.prototype.slice.call(arguments, 1);
    if (!bridge) {
      log('no AndroidBridge (desktop browser): ' + name);
      return;
    }
    try {
      bridge[name].apply(bridge, args);
      log('called ' + name + '(' + args.length + ' args)');
    } catch (e) {
      log('ERROR calling ' + name + ': ' + e);
    }
  }

  function drawCard(done) {
    var ctx = canvas.getContext('2d');
    function draw() {
      ctx.fillStyle = '#fdf6e3';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#6b0f1a';
      ctx.lineWidth = 16;
      ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);
      if (lotusReady) {
        ctx.drawImage(lotus, (canvas.width - 192) / 2, 70, 192, 192);
      }
      ctx.fillStyle = '#5e0b16';
      ctx.textAlign = 'center';
      ctx.font = '64px TestGujarati';
      ctx.fillText('શ્રી વલ્લભ યશોગાન માધુરી', canvas.width / 2, 360);
      ctx.font = '44px TestGujarati';
      ctx.fillText('ગુજરાતી અક્ષરો: ક્ષ જ્ઞ શ્ર દ્ધ હૃ રૂ', canvas.width / 2, 470);
      ctx.fillText('बीच में हिंदी: श्री वल्लभ', canvas.width / 2, 560);
      ctx.font = '36px sans-serif';
      ctx.fillText('Canvas test card · ' + new Date().toISOString().slice(0, 19), canvas.width / 2, 1240);
      var url;
      try {
        url = canvas.toDataURL('image/png');
      } catch (e) {
        log('ERROR: toDataURL failed (tainted canvas?): ' + e);
        return;
      }
      done(url);
    }
    if (document.fonts && document.fonts.load) {
      document.fonts.load('44px TestGujarati').then(draw, draw);
    } else {
      draw();
    }
  }

  function largeImage() {
    var c = document.createElement('canvas');
    c.width = 1600;
    c.height = 1600;
    var ctx = c.getContext('2d');
    var img = ctx.createImageData(c.width, c.height);
    for (var i = 0; i < img.data.length; i++) {
      img.data[i] = (i & 3) === 3 ? 255 : (Math.random() * 256) | 0;
    }
    ctx.putImageData(img, 0, 0);
    return c.toDataURL('image/png');
  }

  var shareText = 'શ્રી વલ્લભ યશોગાન માધુરી\nપરીક્ષણ: “અવતરણ” — ‘એક’ ॥૧॥\nTest line with \\ backslash and "quotes"';

  var actions = {
    shareText: function () { call('shareText', shareText, 'Test subject: પદ ૭'); },
    shareText1: function () { call('shareText', shareText); },
    shareImage: function () {
      drawCard(function (url) {
        log('card: ' + url.length + ' base64 characters');
        call('shareImage', url.slice(url.indexOf(',') + 1), 'પદ-૭ test.png', 'પદ ૭ · caption');
      });
    },
    shareImage2: function () {
      drawCard(function (url) { call('shareImage', url, 'with-data-url-prefix.png'); });
    },
    saveImage: function () {
      drawCard(function (url) { call('saveImage', url.slice(url.indexOf(',') + 1), 'pada-7.png'); });
    },
    shareLarge: function () {
      var url = largeImage();
      log('large image: ' + (url.length / 1048576).toFixed(1) + ' MB of base64');
      call('shareImage', url, 'large-noise.png', 'large payload test');
    },
    copyText: function () { call('copyText', shareText); },
    badImage: function () { call('shareImage', 'bm90IGFuIGltYWdl', 'bad.png', ''); },
    openSheet: function () { sheet.hidden = false; log('sheet opened'); },
    closeSheet: function () { sheet.hidden = true; }
  };

  document.addEventListener('click', function (e) {
    var target = e.target;
    if (target.getAttribute('data-action')) {
      actions[target.getAttribute('data-action')]();
    } else if (target.getAttribute('data-theme')) {
      var theme = target.getAttribute('data-theme');
      document.body.className = 'theme-' + theme;
      localStorage.setItem('testTheme', theme);
      if (bridge && bridge.setTheme) {
        bridge.setTheme(theme);
      }
      log('theme ' + theme);
    }
  });

  window.addEventListener('hashchange', function () { log('route ' + location.hash); });

  // Environment report.
  var launches = (parseInt(localStorage.getItem('launches') || '0', 10) || 0) + 1;
  localStorage.setItem('launches', String(launches));
  var savedTheme = localStorage.getItem('testTheme') || 'light';
  document.body.className = 'theme-' + savedTheme;
  if (bridge && bridge.setTheme) {
    bridge.setTheme(savedTheme);
  }
  var env = [
    ['location', location.href],
    ['origin', location.origin],
    ['secure context', String(window.isSecureContext)],
    ['AndroidBridge', bridge ? 'present' : 'absent'],
    ['appVersion()', bridge ? bridge.appVersion() : '-'],
    ['localStorage launches', String(launches) + ' (must grow across app restarts)'],
    ['devicePixelRatio', String(window.devicePixelRatio)],
    ['user agent', navigator.userAgent]
  ];
  var table = document.getElementById('env');
  env.forEach(function (row) {
    var tr = document.createElement('tr');
    row.forEach(function (cell) {
      var td = document.createElement('td');
      td.textContent = cell;
      tr.appendChild(td);
    });
    table.appendChild(tr);
  });
  if (document.fonts && document.fonts.load) {
    document.fonts.load('16px TestGujarati').then(function (faces) {
      log('@font-face TestGujarati: ' + (faces.length ? 'loaded from fonts/' : 'NOT loaded'));
    });
  }
  drawCard(function (url) { log('canvas toDataURL ok (' + url.length + ' chars)'); });
  log('page loaded');
})();
