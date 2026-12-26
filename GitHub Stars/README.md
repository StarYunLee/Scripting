# GitHub Stars

<table>
  <tr>
    <td align="center" width="25%"><img src="assets/github-stars-preview-stars.jpeg" alt="GitHub Stars 收藏仓库页预览" /></td>
    <td align="center" width="25%"><img src="assets/github-stars-preview-lists.jpeg" alt="GitHub Stars 列表页预览" /></td>
    <td align="center" width="25%"><img src="assets/github-stars-preview-repositories.jpeg" alt="GitHub Stars 仓库页预览" /></td>
    <td align="center" width="25%"><img src="assets/github-stars-preview-settings.jpeg" alt="GitHub Stars 设置页预览" /></td>
  </tr>
</table>

面向 [Scripting App](https://scriptingapp.github.io/) 的非官方 GitHub Stars 与仓库管理应用。在 iPhone 上浏览 Stars、维护自定义列表与本人仓库，并查看个人资料、贡献热力图与常用语言。

当前版本：`26.1226.1`

> 本项目不是 GitHub 或 Scripting App 官方产品，与上述平台无隶属或合作关系。

## 功能

- 按 Star 时间浏览全部已加星仓库，支持关键字搜索
- 独立仓库 Tab 浏览本人仓库，默认公开，可按需显示私有仓库；支持搜索、公开/私有/原创/Fork/归档筛选和多种排序；已设置为 GitHub Pinned 的仓库会优先显示
- 编辑公开仓库的描述、Homepage、Topics 与 Issues 状态；Fork 显示上游状态，支持重新检查、同步上游和查看差异，冲突时不会强制覆盖；输入仓库名称后可确认归档
- Stars 页右上角统一筛选与排序菜单，支持按语言、自定义列表、Star 时间、最近推送、星标数或名称筛选排序
- 粘贴 `owner/repo` 或 GitHub 仓库链接，确认后添加 Star
- 长按仓库卡片可取消 Star；确认后会同时从所有自定义列表中移除
- 创建、重命名、删除 Star Lists，并多选维护仓库归属；删除列表不会取消 Star
- 仓库卡片显示所属列表、语言色标、Star / Fork 数量与最近推送时间
- 点击仓库可在 App 内预览 GitHub 页面
- 个人资料卡展示 Stars、Lists、Followers、Following
- 设置页保留 GitHub Profile 卡片；账户与权限、私有仓库范围和访问令牌操作集中管理
- 未配置访问令牌时默认进入设置，Stars、列表和仓库页提供统一引导；配置完成后返回设置页显示 Profile
- 本地缓存优先打开，支持离线浏览与下拉刷新

## 系统要求

- iPhone 或 iPad
- 已安装 Scripting App
- 需要 GitHub Personal access token (classic)
- 需要联网完成首次同步与写入操作
- 不需要 Scripting Pro

## 安装

1. 下载本项目目录或发布的 `GitHub-Stars.scripting` 安装包。
2. 将 `GitHub Stars` 导入 Scripting App。
3. 在 Scripting 中运行 `GitHub Stars`。
4. 打开设置页，进入「账户与权限」并点击「配置访问令牌」。

远程导入地址：

```text
https://raw.githubusercontent.com/StarYunLee/Scripting/main/GitHub-Stars.scripting
```

## 脚本权限

只有在配置或更换 Token 时点击「粘贴」，脚本才会请求读取剪贴板。你也可以在安全输入框中手动输入。若曾拒绝，可在「Scripting → 设置 → 脚本权限 → GitHub Stars」中允许剪贴板访问。iOS 还可能单独询问是否允许从其他 App 粘贴。此设置不影响 GitHub 令牌的授权范围。

## Token 配置

应用使用 GitHub **Personal access token (classic)** 读取与管理 Stars、列表和个人资料。

1. 打开 GitHub **Settings → Developer settings → Personal access tokens → Tokens (classic)**。
2. 点击 **Generate new token (classic)**，勾选：
   - `user`：读取与管理个人资料、Stars 及 Lists
   - `public_repo`：管理公开仓库，并为公开仓库添加或取消 Star
   - 若需要为私有仓库添加或取消 Star，再额外勾选 `repo`
3. 生成后复制 Token，在 App 设置页进入「账户与权限」，点击「配置访问令牌」并完成验证保存。

Fine-grained PAT 可以只读 Stars，但不能稳定管理自定义列表。完整读写请使用 classic token。

> Token 属于敏感凭据。不要截图、公开或发送给他人。Token 仅在「账户与权限」页的配置或更换编辑区输入，页面不会显示完整 Token。

## 显示与操作

- **Stars**：默认按最近加星排列。可在常驻搜索框中查找，并通过右上角统一菜单按语言、列表或 Star 时间、最近推送、星标数、名称筛选排序；搜索框下方显示总数，筛选或搜索时同时显示匹配数。
- **添加**：右上角 `+` 粘贴仓库地址，无法识别或已经加星会直接说明，确认后才会请求 GitHub。
- **取消 Star**：仅 Stars 页支持长按卡片；列表详情页不提供该操作，避免误当成移出当前分组。
- **列表**：删除自定义列表只去掉分组，不会取消仓库 Star。
- **仓库**：默认只显示本人公开仓库；可在「账户与权限」页开启私有仓库，需 Classic PAT 的 `repo` 权限。可通过常驻搜索框查找仓库；已设置为 GitHub Pinned 的仓库会按 GitHub 顺序置顶显示并标注 Pinned。可编辑描述、Homepage、Topics 和 Issues；Fork 显示上游状态，支持重新检查、同步上游和查看差异，冲突时不会强制覆盖；归档前必须输入仓库名称确认。
- **未配置访问令牌**：启动默认进入设置；Stars、列表和仓库页显示统一引导卡，配置完成后返回设置页显示 Profile。

## 未分组与批量管理

- 「列表 → 未分组」显示还没加入任何列表的 Stars。它只在本机根据归属计算，不会在 GitHub 新建列表，也不计入列表数量。
- 列表详情和未分组常驻搜索框，支持按仓库名、描述或语言搜索。浏览与多选共用搜索结果，进入或退出多选时保留关键词。未加载完整时仅搜索已加载的仓库。
- 在 Stars 右上角筛选菜单选择「批量管理归属」，或点列表详情页右上角的清单图标。直接在当前页面点击卡片多选，可搜索或全选当前结果。选择模式下不会跳转仓库网页。
- 选好后点「管理」，点列表标记加入或移出，再点撤销。仅部分仓库已加入时会询问操作方向。取消管理可回到原有勾选。未指定的归属保留。可在同一批中移出 A 并加入 B。移出最后一个列表后回到「未分组」，不会取消 Star。
- 核对每个仓库的原归属和最终归属，点「应用变更」才写入。每批最多处理 10 个仓库，按 GitHub 返回的仓库与归属核对结果，全成功后自动返回。请保持前台。点停止会在核实已发送的批次后停止。异常时请按结果提示刷新核对，勿重复提交。避免同时在其他设备修改同一批归属。

## 数据来源

数据来自 GitHub REST 与 GraphQL API，用于读取已登录账号的 Stars、Lists、个人资料、贡献日历，以及仓库 Tab 置顶所需的 Pinned 仓库，并在确认后写入 Star 与列表变更。

GitHub 更新接口、权限策略或列表功能后，部分能力可能变化。

## 隐私与安全

- Token 仅保存在当前脚本独立的 iOS Keychain，不进入 Storage、源码、日志或错误文本
- Stars、列表、个人资料等缓存仅保存在本机 Scripting Storage，且不含 Token
- 项目不通过作者服务器转发登录或 GitHub 数据
- 源代码和正常导出的安装包不包含你的 Token、账号缓存或 Keychain 数据
- 断开 GitHub 时，会删除本机访问令牌并清理本机缓存
- 不要分享 Token、Keychain 导出或完整 App 容器备份

## 已知限制

- 仓库 Tab 默认只显示公开仓库；可在「账户与权限」页开启显示私有仓库，并使用带 `repo` 权限的 Classic PAT
- 私有仓库只缓存本机元数据；关闭开关会立即从内存和 Storage 清除这些元数据
- 缺少 `public_repo` 时，添加或取消公开仓库 Star 可能失败
- 不做全站仓库搜索，也不监听剪贴板自动加星
- GitHub Pinned 只能在 GitHub 网页管理，仓库 Tab 仅读取并置顶显示已设置的 Pinned 仓库
- 贡献热力图按 GitHub 返回的日历渲染，历史年份需手动切换

## 项目结构

```text
GitHub Stars/
├── assets/                   应用展示图
├── auth/                     Token 读写与掩码
├── pages/                    Stars、列表、仓库、设置与更新日志
├── services/                 GitHub API、缓存与状态
├── ui/                       卡片、热力图与 Liquid Glass 组件
├── data/                     GitHub Linguist 语言颜色
├── index.tsx                 应用入口
├── changelog.ts              版本更新日志
├── script.json               Scripting 项目元数据
├── LICENSE                   MIT License
└── README.md
```

## 免责声明

本项目仅用于管理本人 GitHub 账号的 Stars、自定义列表和本人仓库。请自行评估第三方脚本、Token 权限和接口变更带来的风险，并遵守 GitHub 与 Scripting App 的服务条款。项目不保证接口永久可用，也不对数据延迟、权限失败、限流或服务端策略变化承担责任。
