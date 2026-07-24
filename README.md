# Find Hub 中国地图定位校正

当前版本：`1.0.1`

这个 Chrome 扩展只在 `https://www.google.com/android/find/` 生效。

它会在 Find Hub 创建 Google 地图的设备标记后，把中国境内的 WGS-84
标记坐标完整转换为 GCJ-02，从而让设备图标与中国道路底图对齐。中国境外
坐标保持不变。扩展不修改 Google Maps 加载器或底图本身。

## 安装

1. 打开 `chrome://extensions/`。
2. 打开右上角的“开发者模式”。
3. 点击“加载已解压的扩展程序”。
4. 选择本文件夹 `find-hub-china-fix`。
5. 回到 Find Hub，按 `Ctrl+Shift+R` 强制刷新。

更新本地代码后，需要先在 `chrome://extensions/` 中点击扩展卡片上的
“重新加载”，再刷新 Find Hub。

## 卸载

在 `chrome://extensions/` 中找到“Find Hub 中国地图定位校正”，点击“移除”。

## 隐私

扩展不请求额外权限，不发送或保存设备位置，也不会访问其他网站。

## 说明

GCJ-02 只在中国境内应用。边界判断使用业界常见的快速矩形范围；对于中国
边境附近或境外飞地，可能需要更精细的行政区边界判断。
