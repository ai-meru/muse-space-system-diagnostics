# muse-space-system-diagnostics

[English](README.md) | **日本語**

Muse スペース「システム診断」の配布用リポジトリ。

## 要約

AIエージェントの常駐ファイル (AGENTS.md、SOUL.md、MEMORY.md など) の健康診断を行う
スペースのソースコード一式を、再生成なしでそのままインストールできる構成で置いている。

このスペースは、Muse 環境の常駐ファイルやメモリファイルの状態を計測し、
計測結果をもとに診断を行って、結果をダッシュボードに表示する。
判断が必要な項目は確認用に提示され、合意した修正はバックアップと
ハッシュ再照合を伴ってエージェントタスクが適用する。
現状のままにすると決めた項目は記録され、再び提示されなくなる。

## 構成

| パス | 内容 |
| --- | --- |
| `app/` | スペース本体のソース (client / server / drizzle)。`space.json`、`package.json`、ロックファイルを含む |
| `manifest.json` | パッケージ情報 (package_format 1, version 0.1.0) |
| `INSTALL.md` | 導入手順 |
| `SHA256SUMS.txt` | app/ 内全ファイルの SHA-256 |

## インストール

Muse に、このリポジトリの URL を渡して「このスペースをインストールして」と依頼する。
手順の正本は [INSTALL.md](INSTALL.md)、機械可読な情報は [manifest.json](manifest.json)。

- シェルスクリプトは含まれない (導入は Muse のビルダーによるソース取り込みで行う)
- 利用者データは含まれない (初期状態は空)
- このスペースは定期ジョブ (managed cron jobs) を宣言していない

## このリポジトリに含まれないもの

配布するのはスペースのソースのみ。実際の Muse 環境でスペースと並んで存在する
個人のファイル — 計測スナップショット、診断履歴、このスペースの運用メモ、
認証情報など — は意図的に含めておらず、今後も追加しない。

## ステータスと既知の制限

- platformVersion 33 で作成されたソース。版が異なる環境では要再検証。
- 依存には Muse 環境内のパスが含まれる (`@hatch/space-sdk` の `/opt/hatch` 配下と、
  `lucide-react` の環境内 `space-deps` 配下。いずれも `package.json` / `bun.lock` に記録)。
- 診断は導入先環境自身のファイルを対象にするため、計測・指摘の内容は環境によって変わる。
- 画面表示などの時刻は、Muse が保持する利用者のタイムゾーン (USER.md の Timezone /
  timezones.yaml の home_tz) を基準にする。タスクが取得して保存した後に有効になる。

## 前提

- Muse 環境 (上記の platformVersion の注記を参照)
- bun 1.3.10

## ライセンス

MIT License — [LICENSE](LICENSE) を参照。Copyright (c) 2026 Meru.
