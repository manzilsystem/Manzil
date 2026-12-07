module.exports = {
  content: [
    "./**/*.html",
    "./js/**/*.js",
    // دليل الأماكن (js/places) ملفات بيانات مش واجهة: أسماء الأماكن فيها كلمات زي «sepia»
    // أو «flex» كانت بتضيف كلاسات Tailwind مش مستخدمة للـCSS مع كل تحديث للبيانات.
    "!./js/places/**"
  ],
  theme: {
    extend: {
      colors: {
        primary: "#071f27",
        secondary: "#2563eb",
      }
    }
  },
  plugins: [],
}