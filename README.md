# DOTA 2 技能工作台

Windows x64 便携工具，用于本机 Dota 2 作弊环境。支持搜索、添加、升级和移除技能。官方「试玩英雄」还支持移除原生技能、按等级修改 KV 数值、模型与特效调色。

## 开始使用

1. 从 [Releases](https://github.com/1119580168/dota-current-skill-editor/releases/latest) 下载 ZIP，完整解压到可写目录。
2. 启动 Steam，运行 `Dota Current Skill Editor.exe`，选择 Dota 2 安装目录并点「一键准备」。
3. 从工具启动游戏。普通本地比赛用桌面面板。官方「试玩英雄」也支持游戏内面板。

升级前退出游戏并在旧版点「恢复工具文件」。解压新版后保留自己的 `data`，再重新准备。技能调色从已下载的 [OMG: Myriad Forge](https://steamcommunity.com/sharedfiles/filedetails/?id=3670933539) 创意工坊地图自动读取粒子。首次使用请先让 Steam 下载地图。

## 开发

需要 Windows 和 Node.js 22.12 或以上。默认构建核验仓库里已编译的原创资源。

```powershell
npm ci
npm test
npm run test:ui
npm run pack
```

Windows 目录版位于 `release/win-unpacked`。资源重编译与支持范围见 [使用说明](docs/current-skill-editor.md)，版本变化见 [更新日志](CHANGELOG.md)。

项目采用 [PolyForm Noncommercial 1.0.0](LICENSE)。第三方许可见 [NOTICE](NOTICE)。Dota 2 和 Steam 属于 Valve，本项目独立维护。
