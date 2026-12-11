/* يسري media="print" على أوراق الأنماط المؤجلة بعد تحميلها.
   الـCSP في المشروع بيمنع الهاندلرز المضمّنة (script-src 'self')، فالتأجيل بيتم من ملف خارجي. */
(function () {
  'use strict';
  var links = document.querySelectorAll('link[data-defer-media]');
  for (var i = 0; i < links.length; i++) links[i].media = 'all';
})();
