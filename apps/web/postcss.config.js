const path = require("path");

module.exports = {
  plugins: {
    tailwindcss: { config: path.join(__dirname, "tailwind.config.js") },
    // Keep web utilities on v3. The shared stylesheet uses v4 theme syntax.
    "@tailwindcss/postcss": { optimize: false },
    autoprefixer: {},
  },
};
