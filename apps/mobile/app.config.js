const { client } = require('../../scripts/releaseConfig.cjs');

module.exports = ({ config }) => {
  // Expo در مرحلهٔ تنظیمات و دوباره هنگام تولید بسته این تابع را صدا می‌زند.
  if (process.env.NODE_ENV === 'production' || process.env.EAS_BUILD_PROFILE === 'production' || process.argv.includes('export')) {
    client('mobile', process.env);
  }
  return config;
};
