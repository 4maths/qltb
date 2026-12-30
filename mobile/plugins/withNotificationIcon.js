const fs = require('node:fs/promises');
const path = require('node:path');
const { AndroidConfig, withAndroidColors, withDangerousMod } = require('expo/config-plugins');

/** Tạo hình và màu cho thông báo đẩy trên Android. React Native Firebase chỉ trỏ tới hai tên này, không tự tạo. */
module.exports = function withNotificationIcon(config, { icon, color }) {
  const withColor = withAndroidColors(config, (mod) => {
    mod.modResults = AndroidConfig.Colors.assignColorValue(mod.modResults, { name: 'notification_icon_color', value: color });
    return mod;
  });
  return withDangerousMod(withColor, ['android', async (mod) => {
    const { projectRoot, platformProjectRoot } = mod.modRequest;
    // Hình 96 × 96 điểm ảnh ứng với 24 dp ở mật độ xxxhdpi.
    const folder = path.join(platformProjectRoot, 'app/src/main/res/drawable-xxxhdpi');
    await fs.mkdir(folder, { recursive: true });
    await fs.copyFile(path.join(projectRoot, icon), path.join(folder, 'notification_icon.png'));
    return mod;
  }]);
};
