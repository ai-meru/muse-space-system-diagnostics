# システム診断スペース — インストール手順 (v0.1.0)

作成日: 2026-12-12
package_format: 1
source_space: sisutemuzhen-duan (システム診断、platformVersion 33, runtime typescript, bun@1.3.10)
機械可読な情報は `manifest.json` を参照。

## このパッケージの特徴
- **シェルスクリプトを一切含まない。** 導入は下記の方法A (ビルダーによるソース取り込み) で行う。
- 利用者データ (計測スナップショット、診断履歴、設定) は含まれない。初期状態は空で始まる。

## 中身
- `manifest.json` — パッケージの版、対象スペース、前提環境、導入方法、除外方針
- `app/` — スペース本体のソース一式 (client/src, server/src, drizzle (マイグレーション3本), space.json, package.json, bun.lock, bunfig.toml, tsconfig.base.json, icon.webp, DATA-PLAN.md, AGENTS.md)
- `SHA256SUMS.txt` — app/ 内全ファイルの SHA-256

## 除外したもの
- `app.db` など (利用者データ)、`diagnosis-history-notes.md` (運用メモ)、`node_modules/`、ビルド成果物、`.harness/`・`audits/` (ビルダー内部状態)

## 導入方法 (方法A: ビルダーによるソース取り込み)
1. このリポジトリ (または ZIP) を任意の作業ディレクトリに取得する。
2. `manifest.json` を確認し、SHA256SUMS.txt があるフォルダで `sha256sum -c SHA256SUMS.txt` を実行して照合する。
3. スペース作成ツール `artifact.create_web_fullstack` で新規スペースを作成する。呼び出しには必須引数をすべて渡すこと。**引数が不足していると作成は開始できない。不足したまま呼び出さないこと。**
   - `name` — 新しいスペースの名前 (例: システム診断)
   - `icon_subject` — 対象スペースの内容を表す、事実ベースの短い説明
   - `verbatim_request` — 取り込み指示の全文。次の内容をすべて含めること:
     - 展開した `app/` フォルダの**絶対パス**
     - そのソースコードをそのまま使用して作成すること
     - 新しい実装を生成せず、既存のソースコードをそのまま取り込むこと (再実装・再生成をしないこと)
     - 変更を許可するのは名称、スラッグ、登録情報、実行環境に必要な設定のみであること
     - クライアント、サーバーアクション、DB スキーマ、マイグレーションの実装は変更しないこと
     - 正規のビルド・登録処理を実施すること
     - ソースを参照できない・許可されない場合は、独自に再実装せず、その制約を報告すること
     - 利用者データは含まれないため、空のデータベースで初期化すること
   - `capabilities` — `public_web_read` と `connectors` を指定すること
4. 作成後、client/src、server/src、drizzle を原本と SHA-256 で照合する
   (名称・スラッグ・説明・title・package.json の name 以外の差分は失敗として扱う。
   drizzle/meta/_journal.json の when タイムスタンプ差分は許容)。
5. アクションで動作を確認し、完了時にスペースへのリンク (hatch://s/<slug>) を提示する。

## 導入後に確認すること
- **定期ジョブ**: 元スペースは space.json に managedCronJobs を宣言していない。引き継ぎ確認は不要。
- **診断の前提**: 計測・診断は、導入先 Muse 環境自身の常駐ファイル (AGENTS.md、SOUL.md、MEMORY.md など) とメモリファイルを対象に、導入先のエージェントが実行する。環境によって対象ファイルの構成が異なり、挙動が変わり得る。
- **タイムゾーン**: 画面表示などの時刻は、導入先の Muse が保持する利用者のタイムゾーン (USER.md の Timezone / timezones.yaml の home_tz) を基準にする。タスクが取得してスペースに保存する方式で、未保存の間は端末のローカルタイムゾーンにフォールバックする。

## 制約
- 依存 `@hatch/space-sdk` は Muse 環境内の絶対パスを前提とする。`lucide-react` も環境内の space-deps 配下の絶対パスを参照している (package.json / bun.lock)。
- platformVersion 33 が前提。配布先の版が異なる場合は要再検証。
- 既存データの移行 (Update) や巻き戻し (Rollback) は対象外。
