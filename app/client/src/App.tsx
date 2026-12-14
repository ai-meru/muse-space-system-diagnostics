import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { OneScreen, SafeAreaTopScrim } from "@hatch/space-sdk/client";
import {
CartesianGrid,
Legend,
Line,
LineChart,
ResponsiveContainer,
Tooltip,
XAxis,
YAxis,
} from "recharts";
import { ArrowLeft, ChevronRight, CircleCheck, PanelLeft, Settings, ShieldCheck, Undo2 } from "lucide-react";
import { api, type ApiResponse } from "./api";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";

// Input limits come from the server action schemas themselves, so the
// editor's fields can never disagree with what the server accepts.
const FIELDS = actionFields<typeof Actions>();

type Dashboard = ApiResponse<typeof api, "getDashboard">;
type TaskFailure = NonNullable<Dashboard["taskFailure"]>;

function taskFailureMessage(f: TaskFailure, lang: Lang): string {
  const t = STR[lang];
  if (f.kind === "measurement") {
    return t.taskFailureMeasurement;
  }
  if (f.stage === "remeasured") {
    return t.taskFailureRepairRemeasured;
  }
  if (f.stage === "remeasure-failed") {
    return t.taskFailureRepairRemeasureFailed;
  }
  return t.taskFailureRepairRemeasuring;
}

function TaskFailureBanner({ failure, lang }: { failure: TaskFailure; lang: Lang }) {
  return (
    <div className="mb-3 rounded-[var(--radius)] border border-[var(--red)] bg-[var(--surface)] px-4 py-3">
      <p className="text-sm font-bold leading-6 text-[var(--text)]">{taskFailureMessage(failure, lang)}</p>
    </div>
  );
}
type Payload = NonNullable<Dashboard["payload"]>;
type MemoryFileContentRecordView = NonNullable<ApiResponse<typeof api, "getMemoryFileContent">["record"]>;
type MemoryFileEditRecordView = NonNullable<ApiResponse<typeof api, "getMemoryFileEditResult">["record"]>;
type FileStat = Payload["systemFiles"][number];
type OutOfScopeItem = Dashboard["diagnosis"]["outOfScopeItems"][number];
type FixableItem = Dashboard["diagnosis"]["fixableItems"][number];
type OutlookLabel = "対処不要" | "個別相談" | "要確認";

// ---------------------------------------------------------------------------
// UI language ("jp" default / "en") — the same policy as the space
// packager. The selection is saved server-side (meta `ui_lang`, via
// setLanguage) and comes back in getDashboard's `lang`; the client
// renders every fixed string through STR. Japanese is the canonical
// wording and English its translation (natural phrasing, same meaning,
// conditions, and procedures). Stored codes — the outlook values
// （対処不要 / 個別相談 / 要確認） and the status codes — are not
// translated in the data; only their display labels are, here.
// Text produced by the background tasks is written in whichever
// language was selected when the task started (the server instructs
// the task), so stored item text is displayed as written.
// ---------------------------------------------------------------------------

type Lang = "jp" | "en";

function localeOf(lang: Lang): string {
  return lang === "en" ? "en-US" : "ja-JP";
}

const STR = {
  jp: {
    languageLabel: "言語",
    languageGroupLabel: "言語",
    loading: "読み込み中…",
    loadFailed: "読み込みに失敗しました。",
    reload: "再読み込み",
    lastMeasured: "最終計測",
    notMeasured: "未計測",
    close: "閉じる",
    unitItems: "件",
    unitItemSingular: "件",
    unitFiles: "ファイル",
    unitBytes: "バイト",
    unitChars: "文字",
    noRecord: "（記録なし）",
    listSep: " ・ ",
    outlookLabel: { "対処不要": "対処不要", "個別相談": "個別相談", "要確認": "要確認" } as Record<OutlookLabel, string>,
    taskFailureMeasurement: "計測タスクが結果を返さずに終了しました。もう一度「今すぐ更新」をお試しください。",
    taskFailureRepairRemeasured: "修正が完了しませんでした。最新の計測と診断を出し直しました。内容を確認して、必要ならもう一度お試しください。",
    taskFailureRepairRemeasureFailed: "修正が完了しませんでした。状態の取り直しにも失敗しました。時間をおいてもう一度「今すぐ更新」をお試しください。",
    taskFailureRepairRemeasuring: "修正が完了しませんでした。現在の状態を確認するため、計測を取り直しています。",
    consultIntro: "これは、AIエージェントの常駐ファイル（AGENTS.md、SOUL.md、MEMORY.md など）の健康診断を行うスペースが出した、二次診断の指摘についての相談文です。",
    consultInstruction: "内容を読んでユーザーと相談して決めてください。決まったら、この相談文を出した診断スペースの確定アクション（excludeDiagnosisItem に title／files／matter を渡す）で結果を記録してください。",
    consultTitleLabel: "タイトル",
    consultOutlookLabel: "見通し",
    consultOutlookSuffix: "（自動修正の対象外です）",
    consultOutlookNone: "自動修正の対象外です",
    consultFilesLabel: "対象ファイル：",
    consultMatterLabel: "事象",
    consultReasonLabel: "理由",
    consultAskLabel: "決めてほしいこと",
    enableIntro: (name: string) => `これは「${name}」のサイドチャット宛ての指示です。利用者の指示として、このサイドチャットでサイドチャットごとのメモリ（このサイドチャット専用の MEMORY.md）を有効にしてください。`,
    enableBullet1: "・このサイドチャット専用の MEMORY.md を作り、有効化したことを最初の項目として記録してください",
    enableBullet2: "・今後、このチャット固有の話（このサイドチャットでの決定や継続事項）は、大元のメモリではなくサイドチャットのメモリに記録してください。すべてのサイドチャットに関わる事実は今まで通り大元で構いません",
    enableBullet3: "・過去に大元へ記録した分の移し替えは、今回はしなくて構いません",
    enableClosing: "有効化できたら、その旨を返信してください。",
    chatNameUnknown: "（チャット名不明）",
    chartResidentLabel: "常駐ファイル合計",
    chartFixedCount: (n: string) => `修正件数：${n} 件`,
    genericRollback: "修正前に作成する日付つきバックアップから対象ファイルを復元すれば元に戻せる。",
    signalMemoryLabel: "MEMORY.md の大きさ",
    signalMemoryStatus: (size: string, pct: string) => `${size}（参考値 25 KiB に対して ${pct}%）`,
    signalMemoryDetail: (bytes: string, lines: string, chars: string) => `${bytes} バイト ・ ${lines} 行 ・ ${chars} 文字`,
    signalCoreLabel: "中核ファイルのカスタマイズ",
    signalCoreStatus: (customized: number, total: number) => `${customized} / ${total} 件がカスタマイズ済み`,
    templateSuffix: "（初期のまま）",
    modifiedSuffix: "（変更あり）",
    signalSkillsLabel: "自作スキル（自分で追加した機能）",
    signalSkillsNone: "自作スキルはまだありません。",
    alertDisk90Title: "永続ホームボリュームの使用率が 90% を超えています",
    alertDisk90Detail: (pct: string, avail: string) => `現在 ${pct}% 使用中 ・ 利用可能容量 ${avail}。早急な対処を検討する目安です。「詳細・棚卸し」の「ディスクの内訳」で、滞留しているファイルを確認してください。`,
    alertDisk80Title: "永続ホームボリュームの使用率が 80% を超えています",
    alertDisk80Detail: (pct: string, avail: string) => `現在 ${pct}% 使用中 ・ 利用可能容量 ${avail}。容量の増え方を確認し、退避や整理を検討し始める目安です。「詳細・棚卸し」の「ディスクの内訳」で内訳を確認できます。`,
    alertTimezoneTitle: "USER.md のタイムゾーンがまだ空欄です",
    alertTimezoneDetail: "Timezone 欄に値が入っていません。日付や時刻の扱いがぶれる原因になります。",
    alertSideChatTitle: "サイドチャットごとの MEMORY.md",
    alertSideChatDisabled: (n: string) => `未有効のサイドチャットが ${n} 件あります`,
    alertSideChatOrphans: (n: string) => `残存ファイルが ${n} 件あります`,
    alertJoin: (parts: string[]) => `${parts.join("。")}。`,
    refAlignmentTitle: "夜間要約（ALIGNMENT_SYNTHESIS）の最終更新",
    refAlignmentDetail: (date: string, bytes: string, age: string) => `${date} ・ ${bytes} バイト${age}`,
    refAgeToday: " ・ 本日",
    refAgeDays: (n: string) => ` ・ ${n} 日前`,
    refAlignmentMissingTitle: "夜間要約は計測できませんでした",
    refAlignmentMissingDetail: "ALIGNMENT_SYNTHESIS.md が見つかりませんでした。",
    fileHeader: "ファイル",
    sizeHeader: "サイズ（B）",
    charsHeader: "文字数",
    linesHeader: "行数",
    updatedHeader: "更新",
    totalLabel: "合計",
    everyMinutes: (n: string) => `${n}分ごと`,
    everySeconds: (n: string) => `${n}秒ごと`,
    everyDays: (n: string) => `${n}日ごと`,
    everyHours: (n: string) => `${n}時間ごと`,
    dailyAt: (hh: string, mm: string) => `毎日 ${hh}:${mm}`,
    runonceAt: (date: string, time: string) => `単発実行：${date} ${time}`,
    autoScheduleDefault: "毎朝 07:24ごろ",
    autoScheduleMorning: (hh: string, mm: string) => `毎朝 ${hh}:${mm}ごろ`,
    autoScheduleDaily: (hh: string, mm: string) => `毎日 ${hh}:${mm}ごろ`,
    openSection: (title: string) => `${title}を開く`,
    closeSection: (title: string) => `${title}を閉じる`,
    systemCronToggle: "システムの定期タスクを見る",
    systemCronClose: "システムの定期タスクを閉じる",
    systemCronSuffix: "（システム）",
    systemCronNone: "システムの定期タスクはありません。",
    categoryLabel: { canonical: "正本", derived: "派生", reference: "参照のみ" } as Record<"canonical" | "derived" | "reference", string>,
    diffFolded: (n: string) => `…（変更のない ${n} 行を省略）`,
    projectExpand: "全文を表示",
    projectCollapse: "閉じる",
    projectExpandAria: (title: string, expanded: boolean) => `「${title}」の説明を${expanded ? "閉じる" : "全文表示する"}`,
    pendingStatusLabel: {
      waiting: "反映待ち",
      "awaiting-regeneration": "再生成待ち",
      "not-reflected": "未反映",
      unverifiable: "確認不能",
      confirmed: "反映確認済み",
    } as Record<string, string>,
    pendingKindLabel: {
      correction: "事実の訂正",
      transition: "状態遷移",
      invalidation: "無効化",
      retirement: "履歴への退場",
    } as Record<string, string>,
    editStatusLabel: {
      saved: "保存しました",
      conflict: "競合のため保存しませんでした",
      failed: "保存できませんでした",
      unverified: "検証できませんでした",
    } as Record<string, string>,
    busyLabel: {
      measurement: "計測と診断を行っています。数分で表示が切り替わります…",
      diagnosis: "計測と診断を行っています。数分で結果が表示されます…",
      repair: "自動修正を実行中です。各項目が今も対象か確認しながら直しています。",
    } as Record<string, string>,
    targetFilesLabel: "対象ファイル",
    proceedLabel: "→ 進めると",
    consultCopiedNotice: "相談文をコピーしました。どのチャットに貼っても相談できます",
    consultCopyFailedNotice: "相談文を自動でコピーできませんでした。項目の下に表示した相談文を手動でコピーしてください。どのチャットに貼っても相談できます",
    consultCopiedInline: "相談文をコピーしました。どのチャットに貼っても相談できます。",
    consultCopyFailedInline: "自動でコピーできませんでした。下の相談文を手動でコピーしてください。どのチャットに貼っても相談できます。",
    consultCloseAria: "相談文の表示を閉じる",
    consultTextAria: "相談文",
    enableCopiedNotice: "有効化の指示文をコピーしました。対象のサイドチャットに貼り付けてください",
    enableCopyFailedNotice: "有効化の指示文を自動でコピーできませんでした。項目の下に表示した指示文を手動でコピーしてください。",
    enableCopiedInline: "有効化の指示文をコピーしました。対象のサイドチャットに貼り付けてください。",
    enableCopyFailedInline: "自動でコピーできませんでした。下の指示文を手動でコピーしてください。",
    enableCloseAria: "有効化の指示文の表示を閉じる",
    enableTextAria: "有効化の指示文",
    errStart: "開始できませんでした。",
    errAgree: "合意を記録できませんでした。",
    errExclude: "除外を記録できませんでした。",
    errPromote: "対象化を切り替えられませんでした。",
    errRestore: "除外を解除できませんでした。",
    errFetchStart: "本文の取得を開始できませんでした。",
    errSaveStart: "保存を開始できませんでした。",
    rebaseNotice: "最新の内容を取得しました。編集案はそのまま残っています。新しい内容を基準に、もう一度差分を確認してください。",
    pcRequiredError: "反映確認を登録するには、対象の派生ファイルと変更前後の文言（照合に必要な最小限の代表文字列）が必要です。",
    hashError: "編集内容のハッシュを計算できませんでした。保存は実行されません。",
    draftCopyFailedNotice: "編集内容を自動でコピーできませんでした。テキストエリアから手動でコピーしてください。",
    repairDoneNotice: "自動修正が完了しました。最新の結果を表示しています。",
    measureDoneNotice: "計測と診断が完了しました。最新の結果を表示しています。",
    fixPlanTitle: "変更内容（対象化した場合に行われる処置）",
    expectedDeltaLabel: (delta: string) => `大きさの変化の見込み：${delta}`,
    impactLabel: (s: string) => `影響：${s}`,
    rollbackLabel: (s: string) => `戻し方：${s}`,
    promotedChip: "今回限り自動修正の対象",
    promoteCancelAria: (title: string) => `「${title}」の今回限り自動修正の対象化を取り消す`,
    promoteAria: (title: string) => `「${title}」を今回限り自動修正の対象にする`,
    promoteCancel: "対象化を取り消す",
    promoteDo: "今回限り自動修正の対象にする",
    deckProceedFixable: "自動修正の対象として残します。",
    deckProceedPromote: "今回限り、自動修正の対象に追加します。",
    deckProceedConsult: "相談文をコピーします。チャットに貼り付けて対応方針を相談できます。",
    deckProceedEnable: "メモリの有効化に必要な指示文をコピーします。",
    deckProceedPromoted: "すでに今回限り自動修正の対象です。そのまま次へ進みます。",
    deckProceedKeep: "この項目はそのままにして、次へ進みます。",
    deckLabelKeep: "対象のまま",
    deckLabelEnable: "有効化の指示文をコピー",
    deckLabelPromote: "今回限り自動修正の対象",
    deckLabelConsult: "相談文をコピー",
    deckLabelPromoted: "対象化済みのまま",
    deckLabelAsIs: "そのまま",
    deckLabelRejectFixable: "直さない（合意済み）",
    deckLabelRejectOos: "診断に出さない（合意済み）",
    deckLabelHold: "保留",
    deckUndoMissingNotice: "取り消し用の除外記録がまだ見つかりません。少し待ってからお試しください。",
    chipFixable: "自動修正対象",
    chipOutOfScope: "自動修正対象外",
    labelCurrentState: "現在の状態",
    labelChange: "変更内容",
    labelImpact: "影響",
    labelRollback: "戻し方",
    labelReason: "理由",
    updateNow: "今すぐ更新",
    busyRepairTitle: "自動修正を実行中",
    busyMeasureTitle: "計測・診断中",
    busyStartedAt: "開始時刻",
    busyShowingLabel: "表示中の計測結果",
    busyShowingAt: (dt: string) => `${dt} 時点`,
    busyNoneYet: "まだありません",
    busyRepairNote: "修正が終わるまで、直前の計測結果を表示しています。",
    busyMeasureNote: "新しい診断結果が得られるまで、前回の結果を表示しています。",
    measureIdleNote: "計測と診断のみ実行します。設定・記憶ファイルは変更しません。",
    repairRunning: "修正中…",
    repairRun: "自動修正を実行",
    repairRunCount: (n: string) => `自動修正を実行（${n}件）`,
    repairNoteHas: "バックアップと直前確認を行ってから修正します。",
    repairNoteNone: "自動修正の対象はありません。",
    noDataTitle: "まだ計測データがありません",
    noDataBody: "「今すぐ更新」を押すと、常駐ファイルと MEMORY.md、いまの状態の目安を実測して表示し、二次診断もあわせて行います。毎朝の自動更新も設定されています。",
    firstMeasure: "最初の計測を開始",
    measuringNow: "計測と診断中…",
    kpiTitle: "初診結果",
    kpiResident: "常駐ファイル合計",
    kpiFiles: (n: string) => `${n} ファイル`,
    kpiMemoryItems: (items: string, lines: string) => `${items} 項目 ・ ${lines} 行`,
    kpiDisk: "永続ホームボリューム",
    kpiAvailable: (v: string) => `利用可能容量 ${v}`,
    diskNote: "使用容量は全体から利用可能容量を差し引いて算出しており、ファイルシステムが確保する予約分を含みます。",
    diskNextTime: "次回の計測で表示されます。",
    kpiRoomsLabel: "メモリファイル作成済み",
    kpiRoomsValue: (a: string, b: string) => `${a} / ${b} 件`,
    kpiUnknown: "確認できませんでした",
    kpiCoreLabel: "中核ファイルのカスタマイズ",
    kpiCoreValue: (a: string, b: string) => `${a} / ${b} 件`,
    kpiSkillsLabel: "自作スキル",
    kpiSkillsValue: (n: string) => `${n} 件`,
    alertsTitle: "注意が必要なもの",
    levelDanger: "要対応",
    levelWarn: "注意",
    levelInfo: "参考",
    diagTitle: "二次診断",
    diagNone: "まだ診断結果がありません。「今すぐ更新」を押すと、計測とあわせて設定ファイルの中身を詳しく見て、最適化できる箇所がないかを診断し、自動修正の対象と対象外を分けて表示します。診断ではファイルは変えません。",
    diagIntro: "設定・記憶ファイルの中身や、ファイルの滞留状況を分析し、見直しが必要な項目を表示します。",
    diagShield: "診断だけでは設定・記憶ファイルは変更されません",
    diagShieldSub: "自動修正には利用者の承認が必要です。",
    diagAboutSummary: "二次診断について",
    diagAboutAria: "二次診断についての補足説明を開く",
    diagAbout1: "二次診断は、計測のたびに自動で実行されます。「今すぐ更新」と毎朝の自動更新で動作は同じです。",
    diagAbout2: "各項目では、指摘の内容や自動修正の可否を確認できます。修正内容が提示されている項目では、期待される効果・影響・戻し方も確認できます。",
    diagAbout3: "見通しが「要確認」「個別相談」の項目は、「相談文をコピー」から文章をコピーし、チャットに貼り付けることで、対応方針を相談できます。",
    diagConsumed: "この診断は自動修正に使用済みです",
    repairResultTitle: "自動修正の結果（直近の実行）",
    repairRanAt: (dt: string) => `実行時刻：${dt}`,
    statusFixed: "直しました",
    statusFailed: "直せませんでした",
    statusSkipped: "見送りました",
    repairFileLine: (name: string, before: string, after: string, delta: string) => `${name}：${before} → ${after} バイト（${delta}）`,
    backupLabel: "バックアップ",
    repairRollbackLine: (s: string) => `戻し方：${s}`,
    countFixable: "自動修正対象",
    countOutOfScope: "自動修正対象外",
    diagZeroTitle: "新たな指摘事項はありません",
    diagZeroBody: "今回の診断では、追加の見直しが必要な項目は検出されませんでした。",
    unconfirmedSideChat: "サイドチャットごとの MEMORY.md は未確認です（有無と中身を確認できなかったため、問題の有無を判断していません）。",
    unconfirmedOrphan: "サイドチャット MEMORY.md の残存ファイルの有無は未確認です（チャット一覧との照合ができなかったため、判断していません）。",
    viewGroupAria: "診断項目の見方",
    viewList: "リスト",
    viewListAria: "リストで見る",
    viewDeck: "デッキ",
    viewDeckAria: "デッキで1件ずつ捌く",
    pendingCount: (n: string) => `${n}件の判断待ち`,
    deckTitle: "判断待ちデッキ",
    deckProgress: (done: string, total: string) => `判断済み ${done} / ${total}件`,
    deckProceedBtn: "進める",
    deckRejectBtn: "却下",
    deckHoldBtn: "保留",
    deckProceedAria: (title: string) => `「${title}」を進める`,
    deckRejectAria: (title: string) => `「${title}」を却下する`,
    deckHoldAria: (title: string) => `「${title}」を保留する`,
    swipeHintLeft: "← 却下",
    swipeHint: "スワイプ操作",
    swipeHintRight: "進める →",
    deckShield: "デッキの判断では設定・記憶ファイルを変更しません。",
    deckAboutSummary: "判断操作について",
    deckAboutAria: "判断操作についての説明を開く",
    deckAboutReject: "却下：診断から除外し、合意済みとして記録します。",
    deckAboutHold: "保留：今回は判断せず、あとで決めます。",
    deckAboutProceed: "進める：カードに示された操作を行います。",
    deckAboutSwipe: "カードを左にスワイプすると却下、右にスワイプすると進めるになります。保留はボタン操作のみです。",
    deckAllDone: "判断待ちはすべて処理しました。自動修正の対象のままにした項目は、下の「自動修正を実行」でまとめて直せます。",
    deckDecidedTitle: "決めたもの",
    deckActionProceed: "進める",
    deckActionReject: "却下",
    deckActionHold: "保留",
    deckUndo: "取り消す",
    deckUndoAria: (title: string) => `「${title}」の判断を取り消す`,
    listFixableTitle: "自動修正対象",
    currentStateLine: (s: string) => `現在の状態：${s}`,
    changeLine: (s: string) => `変更内容：${s}`,
    impactLine: (s: string) => `影響：${s}`,
    rollbackLine: (s: string) => `戻し方：${s}`,
    reasonLine: (s: string) => `理由：${s}`,
    excludeFromDiagnosis: "診断から除外",
    excludeTitleAria: (title: string) => `「${title}」を診断から除外`,
    fixableNote: "個別相談で何もしないと決めた項目は、押した時点で対象外へ移ります。",
    promotedOnlyNote: "自動修正の対象はありません。今回限りで対象化した項目は、下の「自動修正対象外」の一覧にあり、自動修正の対象に含まれています。",
    listOosTitle: "自動修正対象外",
    consultCopy: "相談文をコピー",
    consultCopyAria: (title: string) => `「${title}」の相談文をコピー`,
    enableCopy: "有効化の指示文をコピー",
    enableCopyAria: (name: string) => `「${name}」のサイドチャットのメモリ有効化の指示文をコピー`,
    oosFixPlanNote: "自動修正対象外の項目は、原則として自動修正されません。「今回限り自動修正の対象にする」で追加した項目のみ、今回の自動修正に含まれます。",
    oosNoActionNote: (label: string) => `「${label}」の項目は、個別に対応する必要はありません。`,
    maintenanceEntry: "除外項目の管理",
    maintenanceEntryAria: "除外項目の管理を開く",
    chartTitle: "ファイルサイズの推移",
    chartAria: "常駐ファイル合計とMEMORY.mdのファイルサイズ（KiB）の推移グラフ",
    chartResidentName: "常駐ファイル合計",
    chartEmpty: (n: number) => `グラフに表示できる計測はまだ ${n} 点です。毎朝の自動更新と手動更新で履歴が貯まると、ここに推移グラフが表示されます。`,
    historyTitle: (n: string, state: string) => `計測履歴 ${n}件（${state}）`,
    historyStateAll: "全件表示中",
    historyStateRecent: "直近3件を表示中",
    historyNote: "直近30日間の全計測点を表示しています。グラフの点をタップすると、計測日時・計測値・修正件数を確認できます。",
    historyAboutSummary: "計測履歴について",
    historyAboutAria: "計測履歴についての説明を開く",
    historyColTime: "計測日時",
    historyColResident: "常駐ファイル合計",
    historyColMemory: "MEMORY.md",
    historyAutoFix: (n: string) => `自動修正 ${n} 件`,
    historyNone: "履歴はまだありません。",
    historyClose: "閉じる",
    historyShowAll: (n: string) => `全${n}件を表示`,
    historyCloseAria: "履歴を直近3件に閉じる",
    historyShowAllAria: (n: number) => `履歴を全${n}件表示する`,
    detailsSummary: "詳細・棚卸しを見る",
    detailsSummaryAria: "詳細と棚卸しを見る",
    invSystemFiles: "システムファイル",
    invSystemSummary: (n: string) => `${n}ファイル`,
    invMemoryTotal: (files: string, size: string, people: string, groups: string) => `記憶フォルダ全体：${files} ファイル ・ ${size} ／ 人物ページ ${people} 件 ／ グループページ ${groups} 件`,
    templateNote: "※ テンプレート判定はサイズ一致からの推定です。次回の計測で内容まで含めた判定に切り替わります。",
    invDisk: "ディスクの内訳",
    invDiskSummary: (n: string) => `${n}分類`,
    diskNext: "ディスク容量は次回の計測で表示されます。",
    diskDownloads: "ダウンロードファイル",
    diskDownloadsDesc: "ブラウザでダウンロードしたファイルの保存先です。",
    diskLocation: (path: string) => `保存先：${path}`,
    diskState: (s: string) => `状態：${s}`,
    diskNoFolder: "フォルダなし",
    diskStateValue: (n: string, size: string) => `${n} 件 ・ ${size}`,
    diskAttachments: "添付ファイル",
    diskColLocation: "保存先",
    diskColCount: "件数",
    diskColSize: "サイズ",
    diskMediaLibrary: "メディアライブラリ",
    diskUserFiles: "送付ファイル",
    diskAttachmentsDesc: "利用者から受け取ったファイルの保存領域です。",
    diskBackups: "バックアップファイル",
    diskBackupsFolder: "専用バックアップフォルダ",
    diskBackupsScattered: "個別バックアップ（.bak）",
    diskBackupsScatteredNote: "ホーム／サイドチャット各所の .bak ファイル",
    diskBackupsDesc: "専用フォルダと各所のバックアップファイルの合計です。",
    shownNextTime: "次回の計測で表示されます。",
    invMemoryBreakdown: "MEMORY.mdの内訳",
    invMemorySummary: (n: string) => `${n}項目`,
    invDailyBank: "日次記録・記憶バンク",
    dailyBankNote: "常駐ファイルの合計には含まれない参考情報です。",
    dailyLogsTitle: "日次記録",
    dailyLogsNone: "日次記録はまだありません。",
    bankTitle: "記憶バンク",
    bankNone: "記憶バンクのファイルはまだありません。",
    unitCharsSuffix: (n: string) => `${n} 文字`,
    invSideChat: "サイドチャットのメモリ",
    sideChatSummary: (n: string) => `${n}件`,
    sideChatUnknown: "サイドチャットのメモリは確認できませんでした",
    sideChatCreated: (a: string, b: string) => `${a} / ${b} 件作成済み`,
    sideChatTotalSize: "合計サイズ",
    sideChatMaxFile: "最大ファイル",
    sideChatNoneWord: "なし",
    sideChatNote: "MEMORY.mdの存在を確認した件数です。継続的な読み書きの実行までは判定していません。",
    sideChatOrphanSuffix: "（元のチャットは削除済み）",
    sideChatSizeLabel: (s: string) => `サイズ：${s}`,
    sideChatChars: (n: string) => `${n}文字`,
    sideChatNone: "サイドチャットごとの MEMORY.md はまだありません",
    sideChatOrphanUnknown: "元のチャットが残っているかの照合はできなかったため、残存ファイル（元のチャットが削除されたメモリ）の有無は未確認です。",
    invChatLog: "チャットのログ",
    chatLogNext: "チャットのログは次回の計測で表示されます。",
    chatLogFailed: (err: string) => `チャットのログを取得できませんでした。${err}`,
    chatLogNote: "件数は蓄積された履歴の量で、現在の文脈の埋まり具合（%）ではありません。バーは項目件数が最も多いチャットを100%とした相対表示です。",
    chatLogMeasuredAt: (dt: string) => `計測日時：${dt}`,
    chatLogNone: "チャットはありません。",
    chatLogArchived: (n: string) => `アーカイブ済みチャット（${n}件）`,
    chatLogArchivedAria: (n: number) => `アーカイブ済みチャット${n}件を見る`,
    chatLogMainSuffix: "（メイン）",
    chatLogCounts: (m: string, i: string, c: string) => `メッセージ ${m} 件 ・ 項目 ${i} 件 ・ コンパクション ${c} 回（参考情報）`,
    chatLogMainNote: "メインチャットは作り直しができません。応答の重さを感じる場合は、新しい話題をサイドチャットに分けることも検討してください。",
    invSpaces: "スペース一覧",
    selfSpaceName: "システム診断",
    selfSpaceNote: "現在のスペース",
    invSkills: "自作スキル",
    skillsNone: (n: string) => `自作スキルはまだありません。システム標準スキルは ${n} 件（別枠）です。`,
    skillsSystemNote: (n: string) => `システム標準スキルは ${n} 件（別枠）。`,
    invCron: "定期タスク",
    cronAutoTitle: "システム診断の自動更新",
    cronUserTitle: "利用者・個別設定のタスク",
    cronEnabled: "有効",
    cronDisabled: "無効",
    cronUserNone: "利用者・個別設定のタスクはありません。",
    invProjects: "進行中のプロジェクト",
    projectsNone: "進行中のプロジェクトはありません。",
    invServices: "利用可能なサービス",
    servicesNote: "この環境で利用できるサービスの一覧です。個別の接続（認証）状態までは確認していません。",
    servicesNone: "利用可能なサービスはありません。",
    invPending: "派生層の反映確認待ち",
    pendingIntro: "記憶の訂正が派生層（記憶バンクと夜間要約の派生出力）に反映されたかを確認中の管理記録です。確認期限（登録から72時間）を過ぎても追跡は続きます。",
    pendingNone: "反映確認待ちの記録はありません。",
    pendingOverdue: "期限超過",
    pendingReimport: "再取り込み検出",
    pendingOld: (s: string) => `旧：${s}`,
    pendingNew: (s: string) => `新：${s}`,
    pendingCorrectedAt: (dt: string) => `訂正日時：${dt}`,
    pendingDeadline: (dt: string) => `確認期限：${dt}`,
    pendingLastChecked: (dt: string) => `最終確認：${dt}`,
    pendingNotChecked: "まだ確認していません",
    pendingResult: (s: string) => `確認結果：${s}`,
    invReference: "参考情報",
    referenceNone: "参考情報はありません。",
    memoryFilesEntry: "メモリファイルの参照・編集",
    memoryFilesEntryAria: "メモリファイルの参照・編集の画面を開く",
    footerNote: "数値はすべて計測時点の実測です。",
    backToMain: "システム診断に戻る",
    maintTitle: "除外項目の管理",
    maintIntro: "合意済みの除外項目を確認・管理できます。ここでの変更は、メイン画面やチャットからの指示と同じ記録に反映されます。",
    maintCountFixable: "自動修正から除外",
    maintCountDiagnosis: "診断表示から除外",
    maintShield: "除外設定の変更では、設定・記憶ファイルを変更しません。",
    maintFixableIntro: "自動修正を行わないと合意した項目です。診断結果には表示される場合があります。",
    maintDiagnosisIntro: "診断結果に表示しないと合意した項目です。",
    noneItems: "該当する項目はありません。",
    maintExcludableTitle: "除外できる項目",
    maintExcludableIntro: "今回の診断結果から、今後の自動修正や診断表示の対象外とする項目を選べます。ここで設定した除外は、メイン画面にも即時反映されます。",
    maintFixableCanTitle: "自動修正から除外できる項目",
    maintConsumedNote: "現在の診断は自動修正に使用済みです。修正済みの項目はここには出ません。「今すぐ更新」で新しい診断が出たら、その項目をここから除外できます。",
    maintDiagnosisCanTitle: "診断表示から除外できる項目",
    detailsLabel: "診断の詳細",
    detailsTitleAria: (title: string) => `「${title}」の診断の詳細を開く`,
    excludeFromRepair: "自動修正から除外",
    excludeFromRepairAria: (title: string) => `「${title}」を自動修正から除外`,
    excludedStateLabel: "除外時の状態",
    excludedReasonLabel: "除外理由",
    excludedAtLine: (dt: string) => `除外日時：${dt}`,
    restoreExcluded: "除外を解除",
    restoreAria: (title: string) => `「${title}」の除外を解除`,
    mfTitle: "メモリファイルの参照・編集",
    mfEntryNote: "最新の計測で列挙されたファイルを一覧表示します。ファイルを選択すると、その内容を確認できます。編集できるのは、全文を正確に取得できた正本ファイルに限ります。派生ファイルおよび people・groups は参照のみです。",
    mfCategoryLine: (label: string) => `分類：${label}`,
    mfCloseFileAria: "ファイルの表示を閉じる",
    mfListToggle: "ファイル一覧",
    mfListOpenAria: "ファイル一覧を開く",
    mfListCloseAria: "ファイル一覧を閉じる",
    mfSelectPrompt: "一覧からファイルを選ぶと、ここに本文が表示されます。",
    mfFetching: "本文を取得しています…",
    mfSizeLine: (v: string) => `サイズ：${v}`,
    mfBytesValue: (v: string) => `${v} バイト`,
    mfSizeAtMeasure: (v: string) => `${v} バイト（計測時点）`,
    mfUpdatedLine: (v: string) => `更新日時：${v}`,
    mfUnknown: "不明",
    mfShaLine: (v: string) => `SHA-256：${v}`,
    mfShaFailed: "取得できませんでした",
    mfFetchedLine: (dt: string) => `取得日時：${dt}`,
    mfPartial: (kind: string) => `部分表示です（${kind}を表示しています）。全文ではありません。`,
    mfPartialTail: "末尾のみ",
    mfPartialHead: "先頭のみ",
    mfBodyTruncatedNote: (n: string) => `本文が長いため、一度に表示する量を制限しています（残り約 ${n} 文字）。表示を絞っているだけで、取得した本文そのものは切り捨てていません。`,
    mfShowMore: "続きを表示",
    mfShowMoreAria: "本文の続きを表示",
    mfPartialNoEdit: "部分表示のため、このファイルは編集できません。全文を正確に取得できたファイルだけが編集できます。",
    mfCrlfNote: "このファイルは CRLF 改行を含んでいます。テキストエリアでは改行コードが LF に変わってしまうため、この画面では編集できません（確認なしに変換はしません）。",
    mfEdit: "編集する",
    mfEditAria: (path: string) => `「${path}」を編集`,
    mfEditContentLabel: "編集内容",
    mfEditContentAria: "ファイルの編集内容",
    mfBaseSha: (v: string) => `開いた時点の SHA-256：${v}`,
    mfNoChange: "変更がありません。内容を変更すると差分確認へ進めます。",
    mfHasChange: "変更があります。保存の前に、必ず差分確認を挟みます。",
    mfCancelEdit: "編集をやめる",
    mfConfirmDiff: "差分を確認する",
    mfDiffTitle: "差分の確認",
    mfDiffCounts: (a: string, d: string) => `追加 ${a} 行 ・ 削除 ${d} 行`,
    mfDiffTooBig: (before: string, after: string) => `差分が大きいため、行単位の表示は省略しました。変更前 ${before} 行 → 変更後 ${after} 行です。保存は、編集画面で確認した内容そのものに対して行われます。`,
    mfSaveExplain: "保存すると、書き込みの直前にファイルが変わっていないかをハッシュで照合し、日付つきバックアップを取ってから、一時ファイル経由で置き換えます。書き込み後は読み戻してハッシュが一致するか検証します。",
    mfPcLabel: "派生層への反映確認を登録する",
    mfPcDesc: "事実の訂正・置き換え・状態遷移・無効化を行ったときだけ使います。保存が検証できた場合にのみ登録され、保存の成否とは別に結果を表示します。",
    mfPcKindLabel: "種別",
    mfPcKindAria: "反映確認の種別",
    mfPcTargetLabel: "対象の派生ファイル",
    mfPcTargetAria: "反映確認の対象ファイル",
    mfPcSelectPlaceholder: "選んでください",
    mfPcOldLabel: "変更前の文言（照合に必要な最小限）",
    mfPcOldAria: "変更前の文言",
    mfPcNewLabel: "変更後の文言（照合に必要な最小限）",
    mfPcNewAria: "変更後の文言",
    mfBackEdit: "戻って編集する",
    mfSave: "この内容で保存する",
    mfSaving: "保存しています。ハッシュ照合・バックアップ・書き込み・読み戻し検証を行っています。終わるまでお待ちください…",
    mfSavingMainTitle: "メモリファイルを保存中",
    mfSavingMainNote: "保存が終わるまで、計測・診断（今すぐ更新）と自動修正は開始できません。結果はメモリファイルの画面で確認できます。",
    mfResultUnknownTitle: "保存の結果を確認できませんでした。",
    mfResultUnknownBody: "保存できたかどうかは不明です。成功したものとして扱わず、本文を取得し直して現在の内容を確認してください（取得し直すと編集案は消えるため、先にコピーしてください）。",
    mfRefetch: "本文を取得し直して確認する",
    mfSavedTitle: "保存しました。",
    mfSizeChange: (before: string, after: string) => `大きさ：${before} バイト → ${after} バイト`,
    mfAfterSha: (v: string) => `保存後の SHA-256：${v}`,
    mfBackupRestore: (path: string) => `バックアップ：${path}（戻すときは、このファイルを元の場所へコピーしてください）`,
    mfBackupPlain: (path: string) => `バックアップ：${path}`,
    mfPcRegistered: (dup: boolean) => (dup ? "派生層への反映確認を登録しました（同じ記録がすでにあったため、新規作成はしませんでした）。" : "派生層への反映確認を登録しました。"),
    mfPcRegisterFailed: (note: string) => `反映確認は登録できませんでした。${note}`,
    mfDiagRefreshNote: "診断の表示は次回の計測で更新されます。",
    mfShowBody: "本文を表示する",
    mfShowBodyAria: "保存後の本文を表示する",
    mfConflictTitle: "保存しませんでした。",
    mfConflictBody: "開いた後にファイルが変更されていたため、上書きしませんでした。最新の内容を取得し直すと、編集案を残したまま、新しい内容を基準に編集を続けられます。",
    mfOpenedSha: (v: string) => `開いた時点の SHA-256：${v}`,
    mfCurrentSha: (v: string) => `現在の SHA-256：${v}`,
    mfRefetchLatest: "最新の内容を取得し直す",
    mfBackToEdit: "編集に戻る",
    mfUnverifiedTitle: "保存できたか検証できませんでした。",
    mfFailedTitle: "保存できませんでした。",
    mfFetchFailedTitle: "正確な全文を取得できませんでした。",
    mfRefetchBtn: "再取得する",
    mfRefetchFileAria: (path: string) => `「${path}」の本文を再取得`,
    mfNotFetched: "本文はまだ取得されていません。",
    mfFetchBtn: "本文を取得",
    mfFetchFileAria: (path: string) => `「${path}」の本文を取得`,
    mfDraftNote: "編集案はこのテキストエリアに残っています。必要な場合はコピーして持ち出してください。",
    mfDraftAria: "保持されている編集案",
    mfCopyDraft: "編集内容をコピー",
    mfCopied: "コピーしました",
    mfGroupNone: "該当するファイルはありません。",
    mfOpenFileAria: (path: string) => `「${path}」を開く`,
    mfFileMeta: (bytes: string, chars: string, updatedSuffix: string) => `${bytes} バイト ・ ${chars} 文字${updatedSuffix}`,
    mfFileUpdatedSuffix: (dt: string) => ` ・ 更新 ${dt}`,
    mfRecordsTitle: "編集の記録",
    mfRecordsAboutSummary: "記録について",
    mfRecordsAboutAria: "編集の記録についての説明を開く",
    mfRecordsIntro: "この画面からの直接編集の保存記録です。自動修正の結果とは別に記録しています。変更前後の全文は記録せず、変更前の全文はバックアップ側に保持します。",
    mfRecordsNone: "まだ記録はありません。",
    mfRecordSize: (before: string, after: string) => `大きさ：${before} バイト → ${after} バイト`,
    mfRecordPc: (registered: boolean, note: string | null) => (registered ? "反映確認：登録しました" : `反映確認：登録しませんでした${note ? `（${note}）` : ""}`),
  },
  en: {
    languageLabel: "Language",
    languageGroupLabel: "Language",
    loading: "Loading…",
    loadFailed: "Loading failed.",
    reload: "Reload",
    lastMeasured: "Last measured",
    notMeasured: "Not measured yet",
    close: "Close",
    unitItems: " items",
    unitItemSingular: " item",
    unitFiles: "files",
    unitBytes: "bytes",
    unitChars: "characters",
    noRecord: "(none recorded)",
    listSep: " · ",
    outlookLabel: { "対処不要": "No action needed", "個別相談": "Needs discussion", "要確認": "Needs verification" } as Record<OutlookLabel, string>,
    taskFailureMeasurement: "The measurement task ended without returning a result. Please try “Update now” again.",
    taskFailureRepairRemeasured: "The repair did not complete. A fresh measurement and diagnosis have been taken. Check the results, and try again if needed.",
    taskFailureRepairRemeasureFailed: "The repair did not complete, and rechecking the current state failed as well. Please wait a while and try “Update now” again.",
    taskFailureRepairRemeasuring: "The repair did not complete. The current state is being rechecked.",
    consultIntro: "This is a discussion prompt about a finding from the detailed diagnosis run by a space that checks the health of an AI agent's always-loaded files (AGENTS.md, SOUL.md, MEMORY.md, and so on).",
    consultInstruction: "Please read it and decide together with the user. Once decided, record the outcome through the confirmation action of the diagnosis space that issued this prompt (excludeDiagnosisItem, passing title / files / matter).",
    consultTitleLabel: "Title",
    consultOutlookLabel: "Outlook",
    consultOutlookSuffix: " (not included in auto-repair)",
    consultOutlookNone: "Not included in auto-repair",
    consultFilesLabel: "Target files:",
    consultMatterLabel: "What was found",
    consultReasonLabel: "Reason",
    consultAskLabel: "What needs deciding",
    enableIntro: (name: string) => `This is an instruction for the side chat “${name}”. As an instruction from the user, please enable the per-side-chat memory (a MEMORY.md dedicated to this side chat) in this side chat.`,
    enableBullet1: "- Create a MEMORY.md dedicated to this side chat, and record as its first entry that the memory has been enabled",
    enableBullet2: "- From now on, record matters specific to this chat (decisions made and ongoing items in this side chat) in the side chat's memory, not in the shared memory. Facts that concern all side chats can stay in the shared memory, as before",
    enableBullet3: "- There is no need to move over entries recorded in the shared memory in the past, at least not this time",
    enableClosing: "Once it is enabled, please reply saying so.",
    chatNameUnknown: "(chat name unknown)",
    chartResidentLabel: "Always-loaded files total",
    chartFixedCount: (n: string) => `Items fixed: ${n}`,
    genericRollback: "Restoring the target files from the date-stamped backup created before the repair undoes the change.",
    signalMemoryLabel: "Size of MEMORY.md",
    signalMemoryStatus: (size: string, pct: string) => `${size} (${pct}% of the 25 KiB reference value). Reference value only; not a hard limit.`,
    signalMemoryDetail: (bytes: string, lines: string, chars: string) => `${bytes} bytes · ${lines} lines · ${chars} characters`,
    signalCoreLabel: "Core file customization",
    signalCoreStatus: (customized: number, total: number) => `${customized} of ${total} customized`,
    templateSuffix: " (unmodified default template)",
    modifiedSuffix: " (modified)",
    signalSkillsLabel: "Custom skills (features you added yourself)",
    signalSkillsNone: "No custom skills yet.",
    alertDisk90Title: "The persistent home volume is over 90% full",
    alertDisk90Detail: (pct: string, avail: string) => `Currently ${pct}% used · ${avail} available. Consider dealing with this soon. You can check accumulated files under “Disk breakdown” in “Details & inventory”.`,
    alertDisk80Title: "The persistent home volume is over 80% full",
    alertDisk80Detail: (pct: string, avail: string) => `Currently ${pct}% used · ${avail} available. A good point to check how usage is growing and start considering moving or organizing files. See “Disk breakdown” in “Details & inventory”.`,
    alertTimezoneTitle: "The timezone in USER.md is still blank",
    alertTimezoneDetail: "The Timezone field has no value yet. This can make the handling of dates and times inconsistent.",
    alertSideChatTitle: "Per-side-chat MEMORY.md files",
    alertSideChatDisabled: (n: string) => `${n} side chat${n === "1" ? "" : "s"} do${n === "1" ? "es" : ""} not have memory enabled`,
    alertSideChatOrphans: (n: string) => `${n} leftover file${n === "1" ? "" : "s"} exist${n === "1" ? "s" : ""}`,
    alertJoin: (parts: string[]) => `${parts.join(". ")}.`,
    refAlignmentTitle: "Last update of the nightly summary (ALIGNMENT_SYNTHESIS)",
    refAlignmentDetail: (date: string, bytes: string, age: string) => `${date} · ${bytes} bytes${age}`,
    refAgeToday: " · today",
    refAgeDays: (n: string) => ` · ${n} day${n === "1" ? "" : "s"} ago`,
    refAlignmentMissingTitle: "The nightly summary could not be measured",
    refAlignmentMissingDetail: "ALIGNMENT_SYNTHESIS.md was not found.",
    fileHeader: "File",
    sizeHeader: "Size (B)",
    charsHeader: "Characters",
    linesHeader: "Lines",
    updatedHeader: "Updated",
    totalLabel: "Total",
    everyMinutes: (n: string) => `Every ${n} minute${n === "1" ? "" : "s"}`,
    everySeconds: (n: string) => `Every ${n} second${n === "1" ? "" : "s"}`,
    everyDays: (n: string) => `Every ${n} day${n === "1" ? "" : "s"}`,
    everyHours: (n: string) => `Every ${n} hour${n === "1" ? "" : "s"}`,
    dailyAt: (hh: string, mm: string) => `Daily at ${hh}:${mm}`,
    runonceAt: (date: string, time: string) => `One-time: ${date} ${time}`,
    autoScheduleDefault: "Every morning around 07:24",
    autoScheduleMorning: (hh: string, mm: string) => `Every morning around ${hh}:${mm}`,
    autoScheduleDaily: (hh: string, mm: string) => `Daily around ${hh}:${mm}`,
    openSection: (title: string) => `Open ${title}`,
    closeSection: (title: string) => `Close ${title}`,
    systemCronToggle: "Show system scheduled tasks",
    systemCronClose: "Hide system scheduled tasks",
    systemCronSuffix: " (system)",
    systemCronNone: "There are no system scheduled tasks.",
    categoryLabel: { canonical: "Source of truth", derived: "Derived", reference: "Reference only" } as Record<"canonical" | "derived" | "reference", string>,
    diffFolded: (n: string) => `… (${n} unchanged line${n === "1" ? "" : "s"} omitted)`,
    projectExpand: "Show full text",
    projectCollapse: "Close",
    projectExpandAria: (title: string, expanded: boolean) => (expanded ? `Close the description of “${title}”` : `Show the full description of “${title}”`),
    pendingStatusLabel: {
      waiting: "Awaiting update",
      "awaiting-regeneration": "Awaiting regeneration",
      "not-reflected": "Changes not reflected",
      unverifiable: "Cannot verify",
      confirmed: "Update verified",
    } as Record<string, string>,
    pendingKindLabel: {
      correction: "Factual correction",
      transition: "State transition",
      invalidation: "Invalidation",
      retirement: "Moved to history",
    } as Record<string, string>,
    editStatusLabel: {
      saved: "Saved",
      conflict: "Not saved (conflict)",
      failed: "Could not be saved",
      unverified: "Could not be verified",
    } as Record<string, string>,
    busyLabel: {
      measurement: "Measuring and diagnosing. The display will update in a few minutes…",
      diagnosis: "Measuring and diagnosing. Results will appear in a few minutes…",
      repair: "Running the auto-repair. Each item is re-checked right before it is fixed.",
    } as Record<string, string>,
    targetFilesLabel: "Target files",
    proceedLabel: "→ If you proceed",
    consultCopiedNotice: "Copied the discussion prompt. Paste it into any chat to discuss how to proceed.",
    consultCopyFailedNotice: "The discussion prompt could not be copied automatically. Please copy the text shown below the item manually. Paste it into any chat to discuss how to proceed.",
    consultCopiedInline: "Copied the discussion prompt. Paste it into any chat to discuss how to proceed.",
    consultCopyFailedInline: "Automatic copying failed. Please copy the discussion prompt below manually. Paste it into any chat to discuss how to proceed.",
    consultCloseAria: "Close the discussion prompt",
    consultTextAria: "Discussion prompt",
    enableCopiedNotice: "Copied the enable instruction. Paste it into the target side chat.",
    enableCopyFailedNotice: "The enable instruction could not be copied automatically. Please copy the instruction shown below the item manually.",
    enableCopiedInline: "Copied the enable instruction. Paste it into the target side chat.",
    enableCopyFailedInline: "Automatic copying failed. Please copy the instruction below manually.",
    enableCloseAria: "Close the enable instruction",
    enableTextAria: "Enable instruction",
    errStart: "Could not start.",
    errAgree: "Could not record the agreement.",
    errExclude: "Could not record the exclusion.",
    errPromote: "Could not change the inclusion.",
    errRestore: "Could not undo the exclusion.",
    errFetchStart: "Could not start fetching the content.",
    errSaveStart: "Could not start the save.",
    rebaseNotice: "Fetched the latest content. Your draft is unchanged. Please review the diff against the new content once more.",
    pcRequiredError: "To register an update check, the target derived file and the before/after wording (the minimum representative strings needed for matching) are required.",
    hashError: "Could not compute the hash of the edited content. The save will not run.",
    draftCopyFailedNotice: "The edited content could not be copied automatically. Please copy it manually from the text area.",
    repairDoneNotice: "The auto-repair is complete. Showing the latest results.",
    measureDoneNotice: "Measurement and diagnosis are complete. Showing the latest results.",
    fixPlanTitle: "Planned change (what runs if included)",
    expectedDeltaLabel: (delta: string) => `Expected size change: ${delta}`,
    impactLabel: (s: string) => `Impact: ${s}`,
    rollbackLabel: (s: string) => `How to undo: ${s}`,
    promotedChip: "Included for this run only",
    promoteCancelAria: (title: string) => `Remove “${title}” from this run`,
    promoteAria: (title: string) => `Include “${title}” for this run only`,
    promoteCancel: "Remove from this run",
    promoteDo: "Include for this run only",
    deckProceedFixable: "Keeps this item in the auto-repair.",
    deckProceedPromote: "Adds this item to the auto-repair for this run only.",
    deckProceedConsult: "Copies the discussion prompt. Paste it into any chat to discuss how to proceed.",
    deckProceedEnable: "Copies the instruction needed to enable memory.",
    deckProceedPromoted: "Already included in the auto-repair for this run. Moves on as is.",
    deckProceedKeep: "Leaves this item as is and moves on.",
    deckLabelKeep: "Kept in repair",
    deckLabelEnable: "Enable instruction copied",
    deckLabelPromote: "Included for this run only",
    deckLabelConsult: "Discussion prompt copied",
    deckLabelPromoted: "Already included for this run",
    deckLabelAsIs: "Left as is",
    deckLabelRejectFixable: "Agreed not to fix",
    deckLabelRejectOos: "Excluded from diagnosis (agreed)",
    deckLabelHold: "Deferred",
    deckUndoMissingNotice: "The exclusion record for undoing this is not available yet. Please wait a moment and try again.",
    chipFixable: "Included in auto-repair",
    chipOutOfScope: "Not included in auto-repair",
    labelCurrentState: "Current state",
    labelChange: "Planned change",
    labelImpact: "Impact",
    labelRollback: "How to undo",
    labelReason: "Reason",
    updateNow: "Update now",
    busyRepairTitle: "Running the auto-repair",
    busyMeasureTitle: "Measuring and diagnosing",
    busyStartedAt: "Started at",
    busyShowingLabel: "Results currently shown",
    busyShowingAt: (dt: string) => `as of ${dt}`,
    busyNoneYet: "None yet",
    busyRepairNote: "Showing the results from just before, until the repair finishes.",
    busyMeasureNote: "Showing the previous results until the new diagnosis is ready.",
    measureIdleNote: "Runs measurement and diagnosis only. No settings or memory files are changed.",
    repairRunning: "Repairing…",
    repairRun: "Run auto-repair",
    repairRunCount: (n: string) => `Run auto-repair (${n} item${n === "1" ? "" : "s"})`,
    repairNoteHas: "A backup is taken and each item is re-checked right before it is fixed.",
    repairNoteNone: "There is nothing for the auto-repair to fix.",
    noDataTitle: "No measurement data yet",
    noDataBody: "Press “Update now” to measure the always-loaded files, MEMORY.md, and the current state indicators, and to run the detailed diagnosis as well. A morning auto-update is also set up.",
    firstMeasure: "Start the first measurement",
    measuringNow: "Measuring and diagnosing…",
    kpiTitle: "Initial check results",
    kpiResident: "Always-loaded files total",
    kpiFiles: (n: string) => `${n} files`,
    kpiMemoryItems: (items: string, lines: string) => `${items} items · ${lines} lines`,
    kpiDisk: "Persistent home volume",
    kpiAvailable: (v: string) => `Available ${v}`,
    diskNote: "Used space is calculated as the total minus the available space, and includes the reserve the file system keeps.",
    diskNextTime: "Shown after the next measurement.",
    kpiRoomsLabel: "Memory files created",
    kpiRoomsValue: (a: string, b: string) => `${a} / ${b}`,
    kpiUnknown: "Could not be confirmed",
    kpiCoreLabel: "Core files customized",
    kpiCoreValue: (a: string, b: string) => `${a} / ${b}`,
    kpiSkillsLabel: "Custom skills",
    kpiSkillsValue: (n: string) => `${n}`,
    alertsTitle: "Needs attention",
    levelDanger: "Action needed",
    levelWarn: "Caution",
    levelInfo: "Reference",
    diagTitle: "Detailed diagnosis",
    diagNone: "No diagnosis results yet. Press “Update now” to measure and, along with it, look closely at the contents of the settings files, check for anything that could be optimized, and show the results split into what the auto-repair can handle and what it cannot. The diagnosis itself changes no files.",
    diagIntro: "Analyzes the contents of the settings and memory files and the accumulation and retention of files, and lists the items that need review.",
    diagShield: "The diagnosis alone never changes settings or memory files",
    diagShieldSub: "The auto-repair needs the user's approval.",
    diagAboutSummary: "About the detailed diagnosis",
    diagAboutAria: "Open the notes about the detailed diagnosis",
    diagAbout1: "The detailed diagnosis runs automatically with every measurement. “Update now” and the morning auto-update behave the same way.",
    diagAbout2: "Each item shows what was found and whether the auto-repair can handle it. Where a fix is proposed, you can also see the expected effect, the impact, and how to undo it.",
    diagAbout3: "For items whose outlook is “Needs verification” or “Needs discussion”, copy the text from “Copy discussion prompt” and paste it into a chat to discuss how to proceed.",
    diagConsumed: "This diagnosis has already been used by the auto-repair",
    repairResultTitle: "Auto-repair results (latest run)",
    repairRanAt: (dt: string) => `Run at: ${dt}`,
    statusFixed: "Fixed",
    statusFailed: "Could not fix",
    statusSkipped: "Skipped",
    repairFileLine: (name: string, before: string, after: string, delta: string) => `${name}: ${before} → ${after} bytes (${delta})`,
    backupLabel: "Backup",
    repairRollbackLine: (s: string) => `How to undo: ${s}`,
    countFixable: "Included in auto-repair",
    countOutOfScope: "Not included in auto-repair",
    diagZeroTitle: "No new findings",
    diagZeroBody: "This diagnosis found no items that need further review.",
    unconfirmedSideChat: "Per-side-chat MEMORY.md files are unconfirmed (their presence and contents could not be checked, so no judgment was made about whether there is a problem).",
    unconfirmedOrphan: "Presence of leftover side-chat MEMORY.md files not verified (they could not be cross-checked against the chat list, so no judgment was made).",
    viewGroupAria: "How to view the diagnosis items",
    viewList: "List",
    viewListAria: "View as a list",
    viewDeck: "Deck",
    viewDeckAria: "Review items one at a time.",
    pendingCount: (n: string) => `${n} awaiting a decision`,
    deckTitle: "Review deck",
    deckProgress: (done: string, total: string) => `${done} of ${total} decided`,
    deckProceedBtn: "Proceed",
    deckRejectBtn: "Exclude from diagnosis",
    deckHoldBtn: "Defer",
    deckProceedAria: (title: string) => `Proceed with “${title}”`,
    deckRejectAria: (title: string) => `Exclude “${title}” from diagnosis`,
    deckHoldAria: (title: string) => `Defer “${title}”`,
    swipeHintLeft: "← Exclude",
    swipeHint: "Swipe",
    swipeHintRight: "Proceed →",
    deckShield: "Deck decisions do not change settings or memory files.",
    deckAboutSummary: "About the decisions",
    deckAboutAria: "Open the explanation of the decision actions",
    deckAboutReject: "Exclude from diagnosis: removes the item from the diagnosis and records it as agreed.",
    deckAboutHold: "Defer: decide later instead of now.",
    deckAboutProceed: "Proceed: performs the action shown on the card.",
    deckAboutSwipe: "Swiping a card left excludes it from diagnosis; swiping right proceeds. Deferring is button-only.",
    deckAllDone: "All pending items have been handled. Items left in the auto-repair can be fixed together with “Run auto-repair” below.",
    deckDecidedTitle: "Decided",
    deckActionProceed: "Proceed",
    deckActionReject: "Exclude from diagnosis",
    deckActionHold: "Defer",
    deckUndo: "Undo",
    deckUndoAria: (title: string) => `Undo the decision on “${title}”`,
    listFixableTitle: "Included in auto-repair",
    currentStateLine: (s: string) => `Current state: ${s}`,
    changeLine: (s: string) => `Planned change: ${s}`,
    impactLine: (s: string) => `Impact: ${s}`,
    rollbackLine: (s: string) => `How to undo: ${s}`,
    reasonLine: (s: string) => `Reason: ${s}`,
    excludeFromDiagnosis: "Exclude from diagnosis",
    excludeTitleAria: (title: string) => `Exclude “${title}” from the diagnosis`,
    fixableNote: "An item you decided through discussion to leave alone is no longer included in auto-repair the moment you press this.",
    promotedOnlyNote: "There are no items in the auto-repair. Items included for this run only are in the “Not included in auto-repair” list below and are included in the repair.",
    listOosTitle: "Not included in auto-repair",
    consultCopy: "Copy discussion prompt",
    consultCopyAria: (title: string) => `Copy the discussion prompt for “${title}”`,
    enableCopy: "Copy enable instruction",
    enableCopyAria: (name: string) => `Copy the memory-enable instruction for the side chat “${name}”`,
    oosFixPlanNote: "Items not included in auto-repair are not fixed, as a rule. Only items added with “Include for this run only” are included in this run.",
    oosNoActionNote: (label: string) => `Items marked “${label}” need no individual action.`,
    maintenanceEntry: "Manage exclusions",
    maintenanceEntryAria: "Open exclusion management",
    chartTitle: "File size history",
    chartAria: "Chart of the always-loaded files total and MEMORY.md file sizes (KiB) over time",
    chartResidentName: "Always-loaded files total",
    chartEmpty: (n: number) => `Only ${n} measurement${n === 1 ? "" : "s"} can be charted so far. As history builds up through the morning auto-update and manual updates, the trend chart will appear here.`,
    historyTitle: (n: string, state: string) => `Measurement history: ${n} (${state})`,
    historyStateAll: "showing all",
    historyStateRecent: "showing the latest 3",
    historyNote: "Shows every measurement point from the last 30 days. Tap a point on the chart to see the measurement time, the values, and the number of fixes.",
    historyAboutSummary: "About the measurement history",
    historyAboutAria: "Open the notes about the measurement history",
    historyColTime: "Measured at",
    historyColResident: "Always-loaded files total",
    historyColMemory: "MEMORY.md",
    historyAutoFix: (n: string) => `Auto-fixed: ${n}`,
    historyNone: "No history yet.",
    historyClose: "Close",
    historyShowAll: (n: string) => `Show all ${n}`,
    historyCloseAria: "Collapse the history to the latest 3",
    historyShowAllAria: (n: number) => `Show all ${n} history entries`,
    detailsSummary: "View details & inventory",
    detailsSummaryAria: "View details and inventory",
    invSystemFiles: "System files",
    invSystemSummary: (n: string) => `${n} files`,
    invMemoryTotal: (files: string, size: string, people: string, groups: string) => `Whole memory folder: ${files} files · ${size} / People pages: ${people} / Group pages: ${groups}`,
    templateNote: "* Template detection is inferred from matching sizes. The next measurement switches to detection that includes the contents.",
    invDisk: "Disk breakdown",
    invDiskSummary: (n: string) => `${n} categories`,
    diskNext: "Disk usage will be shown at the next measurement.",
    diskDownloads: "Downloaded files",
    diskDownloadsDesc: "Where files downloaded in the browser are stored.",
    diskLocation: (path: string) => `Location: ${path}`,
    diskState: (s: string) => `State: ${s}`,
    diskNoFolder: "No folder",
    diskStateValue: (n: string, size: string) => `${n} items · ${size}`,
    diskAttachments: "Attachments",
    diskColLocation: "Location",
    diskColCount: "Count",
    diskColSize: "Size",
    diskMediaLibrary: "Media library",
    diskUserFiles: "Files sent to you",
    diskAttachmentsDesc: "Storage for files received from the user.",
    diskBackups: "Backup files",
    diskBackupsFolder: "Dedicated backup folder",
    diskBackupsScattered: "Individual backups (.bak)",
    diskBackupsScatteredNote: ".bak files across the home and side-chat folders",
    diskBackupsDesc: "The total of the dedicated folder and the backups scattered elsewhere.",
    shownNextTime: "Shown at the next measurement.",
    invMemoryBreakdown: "MEMORY.md breakdown",
    invMemorySummary: (n: string) => `${n} items`,
    invDailyBank: "Daily logs & memory bank",
    dailyBankNote: "Reference information; not included in the always-loaded files total.",
    dailyLogsTitle: "Daily logs",
    dailyLogsNone: "No daily logs yet.",
    bankTitle: "Memory bank",
    bankNone: "No memory bank files yet.",
    unitCharsSuffix: (n: string) => `${n} characters`,
    invSideChat: "Side-chat memory",
    sideChatSummary: (n: string) => `${n} items`,
    sideChatUnknown: "Side-chat memory could not be confirmed",
    sideChatCreated: (a: string, b: string) => `${a} / ${b} created`,
    sideChatTotalSize: "Total size",
    sideChatMaxFile: "Largest file",
    sideChatNoneWord: "None",
    sideChatNote: "Counts where a MEMORY.md was confirmed to exist. Whether it is actually read and written continuously is not judged.",
    sideChatOrphanSuffix: " (original chat deleted)",
    sideChatSizeLabel: (s: string) => `Size: ${s}`,
    sideChatChars: (n: string) => `${n} characters`,
    sideChatNone: "No per-side-chat MEMORY.md files yet",
    sideChatOrphanUnknown: "The files could not be cross-checked against the surviving chats, so the presence of leftover files (memory whose original chat was deleted) has not been verified.",
    invChatLog: "Chat logs",
    chatLogNext: "Chat logs will be shown at the next measurement.",
    chatLogFailed: (err: string) => `Could not retrieve the chat logs. ${err}`,
    chatLogNote: "The counts are the accumulated history volume, not how full the current context is (%). The bars are relative, with the chat with the most items at 100%.",
    chatLogMeasuredAt: (dt: string) => `Measured at: ${dt}`,
    chatLogNone: "There are no chats.",
    chatLogArchived: (n: string) => `Archived chats (${n})`,
    chatLogArchivedAria: (n: number) => `View ${n} archived chats`,
    chatLogMainSuffix: " (main)",
    chatLogCounts: (m: string, i: string, c: string) => `${m} messages · ${i} items · ${c} context compactions (reference)`,
    chatLogMainNote: "The main chat cannot be recreated. If responses feel heavy, consider splitting new topics into side chats.",
    invSpaces: "Spaces",
    selfSpaceName: "System Diagnosis",
    selfSpaceNote: "Current space",
    invSkills: "Custom skills",
    skillsNone: (n: string) => `No custom skills yet. System skills: ${n} (counted separately).`,
    skillsSystemNote: (n: string) => `System skills: ${n} (counted separately).`,
    invCron: "Scheduled tasks",
    cronAutoTitle: "System Diagnosis auto-update",
    cronUserTitle: "User & custom tasks",
    cronEnabled: "Enabled",
    cronDisabled: "Disabled",
    cronUserNone: "There are no user or custom tasks.",
    invProjects: "Projects in progress",
    projectsNone: "There are no projects in progress.",
    invServices: "Available services",
    servicesNote: "Services available in this environment. Individual connection (authentication) states are not checked.",
    servicesNone: "There are no available services.",
    invPending: "Pending derived-layer update checks",
    pendingIntro: "Management records for derived-layer update checks: whether memory corrections have been reflected in the derived layer (the memory bank and the nightly summary's derived output). Tracking continues past the check deadline (72 hours after registration).",
    pendingNone: "No update checks are pending.",
    pendingOverdue: "Overdue",
    pendingReimport: "Re-import detected",
    pendingOld: (s: string) => `Old: ${s}`,
    pendingNew: (s: string) => `New: ${s}`,
    pendingCorrectedAt: (dt: string) => `Corrected at: ${dt}`,
    pendingDeadline: (dt: string) => `Check deadline: ${dt}`,
    pendingLastChecked: (dt: string) => `Last checked: ${dt}`,
    pendingNotChecked: "Not checked yet",
    pendingResult: (s: string) => `Check result: ${s}`,
    invReference: "Reference information",
    referenceNone: "No reference information.",
    memoryFilesEntry: "View & edit memory files",
    memoryFilesEntryAria: "Open the memory file viewer and editor",
    footerNote: "All figures are actual values measured at measurement time.",
    backToMain: "Back to System Diagnosis",
    maintTitle: "Manage exclusions",
    maintIntro: "Review and manage the agreed exclusions. Changes here are recorded in the same store as instructions from the main screen or from chat.",
    maintCountFixable: "Excluded from auto-repair",
    maintCountDiagnosis: "Excluded from display",
    maintShield: "Changing exclusion settings does not change settings or memory files.",
    maintFixableIntro: "Items agreed not to be auto-fixed. They may still appear in the diagnosis results.",
    maintDiagnosisIntro: "Items agreed not to be shown in the diagnosis results.",
    noneItems: "No matching items.",
    maintExcludableTitle: "Items you can exclude",
    maintExcludableIntro: "From the current diagnosis results, choose items to keep out of future auto-repair or diagnosis display. Exclusions set here take effect on the main screen immediately.",
    maintFixableCanTitle: "Excludable from auto-repair",
    maintConsumedNote: "The current diagnosis has already been used by the auto-repair, so fixed items do not appear here. Run “Update now” for a new diagnosis, and you can exclude its items here.",
    maintDiagnosisCanTitle: "Excludable from diagnosis display",
    detailsLabel: "Diagnosis details",
    detailsTitleAria: (title: string) => `Open the diagnosis details for “${title}”`,
    excludeFromRepair: "Exclude from auto-repair",
    excludeFromRepairAria: (title: string) => `Exclude “${title}” from the auto-repair`,
    excludedStateLabel: "State at exclusion",
    excludedReasonLabel: "Reason for exclusion",
    excludedAtLine: (dt: string) => `Excluded at: ${dt}`,
    restoreExcluded: "Undo exclusion",
    restoreAria: (title: string) => `Undo the exclusion of “${title}”`,
    mfTitle: "View & edit memory files",
    mfEntryNote: "Lists the files identified during the latest measurement. Select a file to view its contents. Only source-of-truth files whose full contents have been accurately retrieved can be edited. Derived files and people/groups are read-only.",
    mfCategoryLine: (label: string) => `Category: ${label}`,
    mfCloseFileAria: "Close the file view",
    mfListToggle: "File list",
    mfListOpenAria: "Open the file list",
    mfListCloseAria: "Close the file list",
    mfSelectPrompt: "Choose a file from the list to see its content here.",
    mfFetching: "Fetching the content…",
    mfSizeLine: (v: string) => `Size: ${v}`,
    mfBytesValue: (v: string) => `${v} bytes`,
    mfSizeAtMeasure: (v: string) => `${v} bytes (at measurement)`,
    mfUpdatedLine: (v: string) => `Updated: ${v}`,
    mfUnknown: "Unknown",
    mfShaLine: (v: string) => `SHA-256: ${v}`,
    mfShaFailed: "Could not be retrieved",
    mfFetchedLine: (dt: string) => `Fetched at: ${dt}`,
    mfPartial: (kind: string) => `Partial view (showing ${kind} only). This is not the full text.`,
    mfPartialTail: "the end",
    mfPartialHead: "the beginning",
    mfBodyTruncatedNote: (n: string) => `The content is long, so the amount shown at once is limited (about ${n} characters remaining). Only the display is limited; the fetched content itself is not truncated.`,
    mfShowMore: "Show more",
    mfShowMoreAria: "Show more of the content",
    mfPartialNoEdit: "This file cannot be edited because only part of it is shown. Only files whose exact full text was fetched can be edited.",
    mfCrlfNote: "This file contains CRLF line endings. A text area would change them to LF, so it cannot be edited on this screen (no silent conversion is performed).",
    mfEdit: "Edit",
    mfEditAria: (path: string) => `Edit “${path}”`,
    mfEditContentLabel: "Content",
    mfEditContentAria: "File content being edited",
    mfBaseSha: (v: string) => `SHA-256 when opened: ${v}`,
    mfNoChange: "No changes yet. Edit the content to proceed to the diff review.",
    mfHasChange: "There are changes. A diff review always comes before saving.",
    mfCancelEdit: "Cancel editing",
    mfConfirmDiff: "Review the diff",
    mfDiffTitle: "Review the diff",
    mfDiffCounts: (a: string, d: string) => `${a} lines added · ${d} lines removed`,
    mfDiffTooBig: (before: string, after: string) => `The diff is too large to show line by line. Before: ${before} lines → after: ${after} lines. The save applies to exactly the content you reviewed on the edit screen.`,
    mfSaveExplain: "On save, the file is hash-checked right before writing to make sure it has not changed, a date-stamped backup is taken, and the file is replaced via a temporary file. After writing, it is read back and the hashes are verified to match.",
    mfPcLabel: "Register a derived-layer update check",
    mfPcDesc: "Use this only for factual corrections, replacements, state transitions, or invalidations. It is registered only when the save itself is verified, and its result is shown separately from the save outcome.",
    mfPcKindLabel: "Kind",
    mfPcKindAria: "Update check kind",
    mfPcTargetLabel: "Target derived file",
    mfPcTargetAria: "Update check target file",
    mfPcSelectPlaceholder: "Please select",
    mfPcOldLabel: "Wording before the change (minimum needed for matching)",
    mfPcOldAria: "Wording before the change",
    mfPcNewLabel: "Wording after the change (minimum needed for matching)",
    mfPcNewAria: "Wording after the change",
    mfBackEdit: "Back to editing",
    mfSave: "Save with this content",
    mfSaving: "Saving. Hash check, backup, write, and read-back verification are in progress. Please wait…",
    mfSavingMainTitle: "Saving a memory file",
    mfSavingMainNote: "Until the save finishes, measurement/diagnosis (Update now) and auto-repair cannot be started. You can check the result on the memory-files screen.",
    mfResultUnknownTitle: "The save result could not be confirmed.",
    mfResultUnknownBody: "Whether the save succeeded is unknown. Do not treat it as successful; fetch the content again to check the current state (fetching again clears the draft, so copy it first).",
    mfRefetch: "Fetch the content again to check",
    mfSavedTitle: "Saved.",
    mfSizeChange: (before: string, after: string) => `Size: ${before} bytes → ${after} bytes`,
    mfAfterSha: (v: string) => `SHA-256 after saving: ${v}`,
    mfBackupRestore: (path: string) => `Backup: ${path} (to restore, copy this file back to its original location)`,
    mfBackupPlain: (path: string) => `Backup: ${path}`,
    mfPcRegistered: (dup: boolean) => (dup ? "Registered a derived-layer update check (an identical record already existed, so nothing new was created)." : "Registered a derived-layer update check."),
    mfPcRegisterFailed: (note: string) => `The update check could not be registered. ${note}`,
    mfDiagRefreshNote: "The diagnosis display updates at the next measurement.",
    mfShowBody: "Show the content",
    mfShowBodyAria: "Show the content after saving",
    mfConflictTitle: "Not saved.",
    mfConflictBody: "The file changed after you opened it, so it was not overwritten. Fetch the latest content again to keep editing against the new content while keeping your draft.",
    mfOpenedSha: (v: string) => `SHA-256 when opened: ${v}`,
    mfCurrentSha: (v: string) => `Current SHA-256: ${v}`,
    mfRefetchLatest: "Fetch the latest content",
    mfBackToEdit: "Back to editing",
    mfUnverifiedTitle: "Could not verify whether the save succeeded.",
    mfFailedTitle: "Could not be saved.",
    mfFetchFailedTitle: "The exact full text could not be fetched.",
    mfRefetchBtn: "Fetch again",
    mfRefetchFileAria: (path: string) => `Fetch the content of “${path}” again`,
    mfNotFetched: "The content has not been fetched yet.",
    mfFetchBtn: "Fetch content",
    mfFetchFileAria: (path: string) => `Fetch the content of “${path}”`,
    mfDraftNote: "Your draft remains in this text area. Copy it out if you need it.",
    mfDraftAria: "Preserved draft",
    mfCopyDraft: "Copy the edited content",
    mfCopied: "Copied",
    mfGroupNone: "No matching files.",
    mfOpenFileAria: (path: string) => `Open “${path}”`,
    mfFileMeta: (bytes: string, chars: string, updatedSuffix: string) => `${bytes} bytes · ${chars} characters${updatedSuffix}`,
    mfFileUpdatedSuffix: (dt: string) => ` · Updated ${dt}`,
    mfRecordsTitle: "Edit history",
    mfRecordsAboutSummary: "About these records",
    mfRecordsAboutAria: "Open the notes about the edit history",
    mfRecordsIntro: "Save records of direct edits made from this screen, kept separately from the auto-repair results. The full before/after texts are not recorded; the full text from before is kept with the backup.",
    mfRecordsNone: "No records yet.",
    mfRecordSize: (before: string, after: string) => `Size: ${before} bytes → ${after} bytes`,
    mfRecordPc: (registered: boolean, note: string | null) => (registered ? "Update check: registered" : `Update check: not registered${note ? ` (${note})` : ""}`),
  },
} as const;

// 判断待ちデッキ (deck view of the 二次診断 queues). One entry is one
// item still awaiting the user's judgment: a fixable item, or an
// out-of-scope item that has a decision attached (consultable outlook,
// a fix plan that can be promoted, or the side-chat memory enable
// instruction). Decisions are session-local UI state EXCEPT the ones
// that call the existing agreement / exclusion / promotion actions;
// the deck itself never runs the repair and never touches files.
type DeckEntry = { kind: "fixable" | "oos"; key: string; title: string; item: FixableItem | OutOfScopeItem };
type DeckDecision = {
  key: string;
  kind: "fixable" | "oos";
  title: string;
  matter: string;
  action: "proceed" | "reject" | "hold";
  actionLabel: string;
  source?: "fixable" | "outOfScope";
  promoted?: boolean;
  item: FixableItem | OutOfScopeItem;
};

function effectiveOutlook(item: OutOfScopeItem): OutlookLabel | null {
  if (item.outlook) return item.outlook;
  // Stored diagnoses from before the outlook field existed carry no label.
  // Infer nothing in general — except the bank duplication/bloat item,
  // whose disposition the user has already decided as 対処不要 (it resolves
  // naturally through upstream regeneration, no individual action needed).
  if (item.title.toLowerCase().includes("bank")) return "対処不要";
  return null;
}

// 相談文 (consultation text) for one out-of-scope item. Self-contained:
// it can be pasted into ANY chat — not just this space's side chat — and
// the consultation can proceed from the text alone. It opens by describing
// the originating space's ROLE (never its display name or slug: this space
// is redistributed to other users who recreate it under their own name and
// slug, so a fixed name/slug would not survive deployment), then gives the
// receiving agent a short instruction (consult with the user, then record
// the outcome through the originating space's excludeDiagnosisItem
// action). The rest is
// built ONLY from the item as displayed — title, outlook, target files
// (one per line), matter, reason — with no invented questions. The title /
// files / matter lines use the item's values verbatim: they double as the
// identification the chat side matches character-for-character against the
// record when calling excludeDiagnosisItem (title + files + matter).
// Read-only: building or copying this text never touches any record.
function buildConsultationText(item: OutOfScopeItem, lang: Lang): string {
  const t = STR[lang];
  const files = item.files ?? [];
  const matter = item.matter ?? item.title;
  const outlook = effectiveOutlook(item);
  const sep = lang === "en" ? ": " : "：";
  return [
    t.consultIntro,
    "",
    t.consultInstruction,
    "",
    `${t.consultTitleLabel}${sep}${item.title}`,
    outlook
      ? `${t.consultOutlookLabel}${sep}${t.outlookLabel[outlook]}${t.consultOutlookSuffix}`
      : `${t.consultOutlookLabel}${sep}${t.consultOutlookNone}`,
    t.consultFilesLabel,
    ...(files.length > 0 ? files : [t.noRecord]),
    `${t.consultMatterLabel}${sep}${matter}`,
    `${t.consultReasonLabel}${sep}${item.reason}`,
    "",
    `${t.consultAskLabel}${sep}${item.reason}`,
  ].join("\n");
}

function isConsultable(item: OutOfScopeItem): boolean {
  const outlook = effectiveOutlook(item);
  return outlook === "要確認" || outlook === "個別相談";
}

// サイドチャットのメモリ未有効の項目 (title fixed by the diagnosis
// rules). These get an extra 「有効化の指示文をコピー」 button: the fixed
// instruction text below is delivered into that side chat to enable its
// dedicated memory. Read-only, exactly like the consultation copy —
// building or copying it never touches any record. The legacy title is
// still matched so items saved by diagnoses run before the wording was
// unified keep their button until the next diagnosis replaces them.
const ROOM_MEMORY_DISABLED_TITLE = "サイドチャットのメモリが未有効です";
const ROOM_MEMORY_DISABLED_TITLE_LEGACY = "部屋メモリが未有効です";
// The same item written by a diagnosis run in English mode.
const ROOM_MEMORY_DISABLED_TITLE_EN = "Side-chat memory is not enabled";

function isRoomMemoryDisabled(item: OutOfScopeItem): boolean {
  return (
    item.title === ROOM_MEMORY_DISABLED_TITLE ||
    item.title === ROOM_MEMORY_DISABLED_TITLE_LEGACY ||
    item.title === ROOM_MEMORY_DISABLED_TITLE_EN
  );
}

// The chat a 未有効 item belongs to: its files carry
// "side-chats/<chat-id>/MEMORY.md（未作成）". Resolve the display name
// from the measured room list when available; fall back to the 「…」
// name the diagnosis wrote into the matter, then to the chat id itself.
function roomMemoryChatName(item: OutOfScopeItem, rooms: { chatId: string; name: string }[], lang: Lang): string {
  const file = (item.files ?? [])[0] ?? "";
  const idMatch = file.match(/side-chats\/([^/]+)\/MEMORY\.md/);
  const chatId = idMatch?.[1];
  if (chatId) {
    const room = rooms.find((r) => r.chatId === chatId);
    if (room) return room.name;
  }
  const matterMatch = (item.matter ?? "").match(/「([^」]+)」/) ?? (item.matter ?? "").match(/“([^”]+)”/);
  if (matterMatch?.[1]) return matterMatch[1];
  return chatId ?? STR[lang].chatNameUnknown;
}

function buildEnableInstructionText(chatName: string, lang: Lang): string {
  const t = STR[lang];
  return [
    t.enableIntro(chatName),
    t.enableBullet1,
    t.enableBullet2,
    t.enableBullet3,
    t.enableClosing,
  ].join("\n");
}

function outlookChipStyle(outlook: OutlookLabel): { color: string; border: string } {
  if (outlook === "対処不要") return { color: "var(--accent)", border: "var(--accent)" };
  if (outlook === "要確認") return { color: "var(--amber)", border: "var(--amber)" };
  return { color: "var(--dim)", border: "var(--border)" };
}

const fmt = (n: number, lang: Lang) => n.toLocaleString(localeOf(lang));

function fmtBytes(b: number): string {
  if (b >= 1024 * 1024 * 1024) return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GiB`;
  if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MiB`;
  if (b >= 1024) return `${(b / 1024).toFixed(2)} KiB`;
  return `${b} B`;
}

// Every displayed datetime is rendered in the user's kept timezone
// (the timezone Muse keeps for the user — the Timezone field in
// ~/USER.md, or home_tz in ~/workspace/user/timezones.yaml), which the
// server records at measurement time and serves as getDashboard's
// `timezone`. While no kept timezone has been recorded yet (tz null),
// rendering falls back to the viewer's device-local zone, as before.
function fmtDateTime(iso: string | null, lang: Lang, tz?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(localeOf(lang), {
    ...(tz ? { timeZone: tz } : {}),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// 除外日時 for the exclusion-management view: rendered in the user's
// kept timezone like every other displayed datetime (the date format
// follows the selected language's locale).
function fmtExcludedAt(iso: string | null, lang: Lang, tz?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(localeOf(lang), {
    ...(tz ? { timeZone: tz } : {}),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Display-only cleanup for an exclusion record's note: notes written by
// the agreement actions start with the agreement date (e.g.
// "2026-12-05に…と合意したため"), which duplicates the separately
// displayed 除外日時， so the leading date is dropped for display. The
// stored record and the agreement itself are never changed.
function stripNoteDatePrefix(note: string): string {
  const stripped = note
    .replace(/^\s*\d{4}年\d{1,2}月\d{1,2}日に\s*/, "")
    .replace(/^\s*\d{4}[-/]\d{1,2}[-/]\d{1,2}日に\s*/, "");
  return stripped.trim().length > 0 ? stripped : note;
}

function fmtTime(iso: string | null, lang: Lang, tz?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString(localeOf(lang), { ...(tz ? { timeZone: tz } : {}), hour: "2-digit", minute: "2-digit" });
}

function fmtDay(iso: string, lang: Lang, tz?: string | null): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(localeOf(lang), { ...(tz ? { timeZone: tz } : {}), month: "numeric", day: "numeric" });
}

function fmtDelta(n: number, lang: Lang): string {
  const unit = STR[lang].unitBytes;
  if (n < 0) return `−${fmt(-n, lang)} ${unit}`;
  if (n > 0) return `+${fmt(n, lang)} ${unit}`;
  return `±0 ${unit}`;
}

// Tooltip for one measured point of the ファイルサイズの推移 graph:
// the measurement's date/time, both series values (KiB and bytes), and
// how many items the repair embedded in that run fixed.
type ChartPointDatum = {
  at: string;
  memoryKiB: number;
  residentKiB: number;
  memoryBytes: number;
  residentBytes: number;
  fixedCount: number;
};

function ChartPointTooltip({ active, payload, lang = "jp", tz = null }: { active?: boolean; payload?: readonly { payload: ChartPointDatum }[]; lang?: Lang; tz?: string | null }) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;
  const t = STR[lang];
  const sep = lang === "en" ? ": " : "：";
  return (
    <div className="rounded-lg px-3 py-2 text-xs leading-5" style={{ background: "#131a22", border: "1px solid #243040", color: "#e8eef4" }}>
      <p className="num font-bold">{fmtDateTime(point.at, lang, tz)}</p>
      <p className="num">MEMORY.md{sep}{point.memoryKiB.toFixed(2)} KiB{lang === "en" ? ` (${fmt(point.memoryBytes, lang)} B)` : `（${fmt(point.memoryBytes, lang)} B）`}</p>
      <p className="num">{t.chartResidentLabel}{sep}{point.residentKiB.toFixed(2)} KiB{lang === "en" ? ` (${fmt(point.residentBytes, lang)} B)` : `（${fmt(point.residentBytes, lang)} B）`}</p>
      <p className="num">{t.chartFixedCount(fmt(point.fixedCount, lang))}</p>
    </div>
  );
}

// Shared clipboard copy with the sandboxed-iframe fallbacks: race the
// async Clipboard API against a timeout (its promise can stay pending
// inside the iframe, which would swallow the tap), then fall back to a
// temporary textarea + execCommand("copy") inside the tap's
// user-activation window. Returns whether the copy succeeded.
async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await Promise.race([
        navigator.clipboard.writeText(text),
        new Promise<never>((_resolve, reject) => {
          setTimeout(() => reject(new Error("clipboard timeout")), 2000);
        }),
      ]);
      return true;
    }
  } catch {
    // fall through to the execCommand fallback
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

// 戻し方 (per item). Items from diagnoses saved before the per-item
// rollback field existed carry none; those fall back to a generic
// sentence (in the selected language) so the line never goes missing.
function itemRollback(item: FixableItem, lang: Lang): string {
  return item.rollback && item.rollback.trim().length > 0 ? item.rollback : STR[lang].genericRollback;
}

const MEMORY_LIMIT_BYTES = 25 * 1024;
const CORE_TEMPLATE_BYTES: Record<string, number> = {
  "AGENTS.md": 886,
  "SOUL.md": 795,
  "TOOLS.md": 337,
  "HEARTBEAT.md": 113,
};
const CORE_FILES = ["AGENTS.md", "SOUL.md", "TOOLS.md", "HEARTBEAT.md"] as const;

type Signal = { key: string; label: string; status: string; tripped: boolean; detail: string; detailLines?: string[]; noStatusChip?: boolean };

// 初診の状態表示は「情報」だけを並べる: 正常・異常の判定ラベルは付けない。
// 特に MEMORY.md の大きさは、25 KiB という参考値（他製品の公表値に由来）
// に対する割合を情報として示すだけで、Muse の上限として扱わない。
// カスタマイズが進んでいること自体も注意状態ではないため、どの信号も
// tripped にはしない（注意への振り分けは buildAlerts 側の定義済み条件
// だけで行う）。
function buildSignals(p: Payload, lang: Lang): { signals: Signal[] } {
  const t = STR[lang];
  const signals: Signal[] = [];
  const checklist = p.checklist ?? null;
  const templateNames = checklist
    ? checklist.coreTemplateNames
    : CORE_FILES.filter((name) => {
        const f = p.systemFiles.find((x) => x.name === name);
        return f != null && f.bytes === CORE_TEMPLATE_BYTES[name];
      });
  const templateCount = CORE_FILES.filter((n) => templateNames.includes(n)).length;
  const customizedCount = CORE_FILES.length - templateCount;
  const mem = p.systemFiles.find((f) => f.name === "MEMORY.md");
  const memBytes = mem?.bytes ?? 0;
  const memPct = (memBytes / MEMORY_LIMIT_BYTES) * 100;
  signals.push({
    key: "memory",
    label: t.signalMemoryLabel,
    status: t.signalMemoryStatus(fmtBytes(memBytes), memPct.toFixed(0)),
    tripped: false,
    noStatusChip: true,
    detail: t.signalMemoryDetail(fmt(memBytes, lang), fmt(mem?.lines ?? 0, lang), fmt(mem?.chars ?? 0, lang)),
  });
  signals.push({
    key: "core",
    label: t.signalCoreLabel,
    status: t.signalCoreStatus(customizedCount, CORE_FILES.length),
    tripped: false,
    noStatusChip: true,
    detail: CORE_FILES.map((n) => {
      const f = p.systemFiles.find((x) => x.name === n);
      const isT = templateNames.includes(n);
      return `${n} ${f ? fmtBytes(f.bytes) : "—"}${isT ? t.templateSuffix : t.modifiedSuffix}`;
    }).join(t.listSep),
    detailLines: CORE_FILES.map((n) => {
      const f = p.systemFiles.find((x) => x.name === n);
      const isT = templateNames.includes(n);
      return `${n} ${f ? fmtBytes(f.bytes) : "—"}${isT ? t.templateSuffix : t.modifiedSuffix}`;
    }),
  });
  const skillCount = p.customSkills.length;
  signals.push({
    key: "skills",
    label: t.signalSkillsLabel,
    status: `${fmt(skillCount, lang)} ${t.unitItems}`,
    tripped: false,
    // 自作スキルの有無や件数は良し悪しを評価できないため、判定チップは付けない。
    noStatusChip: true,
    detail: skillCount > 0 ? p.customSkills.map((s) => s.name).join(t.listSep) : t.signalSkillsNone,
    detailLines: skillCount > 0 ? p.customSkills.map((s) => s.name) : undefined,
  });
  return { signals };
}

type AlertItem = { level: "danger" | "warn" | "info"; title: string; detail: string };

// サイドチャットごとの MEMORY.md の出し分けに使う事実（仕様 §8.2）。
// 存在そのものは正常な状態なので、それだけでは「注意が必要なもの」に
// 入れない。注意に入るのは (a) メモリ未有効のサイドチャットがある場合と
// (b) 残存ファイル（元のチャットが無い MEMORY.md）がある場合だけ。
// どちらの件数も、確定できないときは null にして推測で埋めない:
// - 未有効の件数は、チェックが走り（sideChatMemoryStatus "checked"）
//   サイドチャット一覧（sideChatRooms）が記録されているときだけ確定する。
// - 残存ファイルの件数は、照合が済んだとき（sideChatOrphanStatus
//   "checked"、または各エントリに orphan フラグがある場合）だけ確定
//   する。"unknown" のときは件数を出さず、確定できる範囲（未有効の
//   有無）だけで出し分ける。
type SideChatMemoryFacts = {
  disabledCount: number | null;
  orphanCount: number | null;
};

function sideChatMemoryFacts(checklist: NonNullable<Payload["checklist"]>): SideChatMemoryFacts {
  const rooms = checklist.sideChatRooms ?? null;
  const disabledCount =
    checklist.sideChatMemoryStatus === "checked" && rooms != null
      ? rooms.filter((r) => !r.hasMemory).length
      : null;
  const memories = checklist.sideChatMemories ?? [];
  let orphanCount: number | null = null;
  if (checklist.sideChatOrphanStatus === "checked") {
    orphanCount = memories.filter((m) => m.orphan === true).length;
  } else if (checklist.sideChatOrphanStatus == null && memories.some((m) => m.orphan != null)) {
    // 照合状態の記録が無いスナップショットでも、エントリに orphan
    // フラグがあればその範囲で件数を確定できる。
    orphanCount = memories.filter((m) => m.orphan === true).length;
  }
  return { disabledCount, orphanCount };
}

// 使用容量は「全体 − 利用可能容量」で算出する（df の Used は使わない）。
// ファイルシステムの予約領域はこの定義では使用容量に含まれるため、
// 全体 = 使用 + 利用可能 が常に一致する。
function diskUsedBytes(disk: NonNullable<Payload["disk"]>): number {
  return Math.max(0, disk.totalBytes - disk.availableBytes);
}

function buildAlerts(p: Payload, lang: Lang): AlertItem[] {
  const t = STR[lang];
  const alerts: AlertItem[] = [];
  // 永続ホームボリュームの容量判定（ディスクレポート 2.3 の警戒値）。
  // 判定は使用率のみで行う: 80% 以上で「注意」、90% 以上ではより強い
  // 注意（要対応）として出す。対応する利用可能容量は実測した全体容量
  // から算出する（250 GiB 環境では 80% が利用可能 50 GiB、90% が
  // 25 GiB に相当するが、固定値としては使わない）。
  // 現在の実測は約 0.8% なので、通常時はここに何も出ないのが正しい。
  if (p.disk && p.disk.totalBytes > 0) {
    const usedRatio = diskUsedBytes(p.disk) / p.disk.totalBytes;
    const usedPct = (usedRatio * 100).toFixed(1);
    if (usedRatio >= 0.9) {
      alerts.push({
        level: "danger",
        title: t.alertDisk90Title,
        detail: t.alertDisk90Detail(usedPct, fmtBytes(p.disk.availableBytes)),
      });
    } else if (usedRatio >= 0.8) {
      alerts.push({
        level: "warn",
        title: t.alertDisk80Title,
        detail: t.alertDisk80Detail(usedPct, fmtBytes(p.disk.availableBytes)),
      });
    }
  }
  const checklist = p.checklist ?? null;
  if (checklist) {
    if (checklist.userTimezone.trim() === "") {
      alerts.push({ level: "warn", title: t.alertTimezoneTitle, detail: t.alertTimezoneDetail });
    }
    // サイドチャットごとの MEMORY.md は、異常（未有効・残存ファイル）が
    // あるときだけ注意に入れ、文面は存在自体ではなく異常の内訳を事実
    // として示す。異常が無い場合はここには出さず、初診結果の状態表示
    // 枠（「メモリファイル作成済みのサイドチャット N 件／全 M 件」）に置く。
    const scFacts = sideChatMemoryFacts(checklist);
    const scParts: string[] = [];
    if (scFacts.disabledCount != null && scFacts.disabledCount > 0) {
      scParts.push(t.alertSideChatDisabled(fmt(scFacts.disabledCount, lang)));
    }
    if (scFacts.orphanCount != null && scFacts.orphanCount > 0) {
      scParts.push(t.alertSideChatOrphans(fmt(scFacts.orphanCount, lang)));
    }
    if (scParts.length > 0) {
      alerts.push({ level: "warn", title: t.alertSideChatTitle, detail: t.alertJoin(scParts) });
    }
  }
  return alerts;
}

// 参考情報: 注意条件が定義されていない、状態の記録として置く情報。
// 「注意が必要なもの」の件数には含めない。夜間要約（ALIGNMENT_SYNTHESIS）
// の最終更新は鮮度に異常条件が定義されていないため、ここに置く。
function buildReferenceInfo(p: Payload, lang: Lang, tz?: string | null): AlertItem[] {
  const t = STR[lang];
  const items: AlertItem[] = [];
  const checklist = p.checklist ?? null;
  if (checklist) {
    if (checklist.alignmentSynthesisUpdatedAt) {
      const d = new Date(checklist.alignmentSynthesisUpdatedAt);
      const ageDays = Number.isNaN(d.getTime()) ? null : Math.floor((Date.now() - d.getTime()) / (24 * 60 * 60 * 1000));
      const age = ageDays != null ? (ageDays === 0 ? t.refAgeToday : t.refAgeDays(fmt(ageDays, lang))) : "";
      items.push({
        level: "info",
        title: t.refAlignmentTitle,
        detail: `${t.refAlignmentDetail(fmtDateTime(checklist.alignmentSynthesisUpdatedAt, lang, tz), fmt(checklist.alignmentSynthesisBytes, lang), age)}${lang === "en" ? "." : "。"}`,
      });
    } else {
      items.push({ level: "info", title: t.refAlignmentMissingTitle, detail: t.refAlignmentMissingDetail });
    }
  }
  return items;
}

function Bar({ pct, color, minPct = 1 }: { pct: number; color?: string; minPct?: number }) {
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--border)]">
      <div className="h-full rounded-full" style={{ width: `${Math.max(minPct, Math.min(100, pct))}%`, background: color ?? "var(--accent)" }} />
    </div>
  );
}

function SectionTitle({ children, count, countSuffix }: { children: string; count?: number; countSuffix?: string; countDim?: boolean }) {
  return (
    <div className="mb-3 flex items-baseline gap-2">
      <h2 className="text-lg font-bold text-[var(--text)]">{children}</h2>
      {count != null && <span className="num text-sm font-bold text-[var(--dim)]">{count}{countSuffix}</span>}
      <div className="h-px flex-1 bg-[var(--border)]" />
    </div>
  );
}

function TargetFilesLine({ files, label, plain = false, lang }: { files: string[]; label?: string; plain?: boolean; lang: Lang }) {
  const t = STR[lang];
  const resolvedLabel = label ?? t.targetFilesLabel;
  const sep = lang === "en" ? ": " : "：";
  // plain: same typeface and color as the card's other body rows (no
  // monospace .num, no dim gray). Used only on the list-view diagnosis
  // cards; every other call site keeps the default rendering.
  if (plain) {
    if (files.length <= 1) {
      return <p className="mt-1 text-xs leading-5 text-[var(--text)]">{resolvedLabel}{sep}{files.join(t.listSep) || t.noRecord}</p>;
    }
    return (
      <div className="mt-1">
        <p className="text-xs leading-5 text-[var(--text)]">{resolvedLabel}{sep}</p>
        <ul className="mt-0.5 space-y-0.5">
          {files.map((f, i) => (
            <li key={`${f}-${i}`} className="break-all pl-3 text-xs leading-5 text-[var(--text)]">{f}</li>
          ))}
        </ul>
      </div>
    );
  }
  if (files.length <= 1) {
    return <p className="num mt-1 text-xs text-[var(--dim)]">{resolvedLabel}{sep}{files.join(t.listSep) || t.noRecord}</p>;
  }
  return (
    <div className="mt-1">
      <p className="num text-xs text-[var(--dim)]">{resolvedLabel}{sep}</p>
      <ul className="mt-0.5 space-y-0.5">
        {files.map((f, i) => (
          <li key={`${f}-${i}`} className="num break-all pl-3 text-xs text-[var(--dim)]">{f}</li>
        ))}
      </ul>
    </div>
  );
}

// Deck card info row: a small gray label on its own line, the body text
// below it in the card's unified body size.
function DeckInfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-xs text-[var(--dim)]">{label}</p>
      <div className="mt-0.5 text-sm leading-6 text-[var(--text)]">{children}</div>
    </div>
  );
}

function DeckFilesRow({ files, lang }: { files: string[]; lang: Lang }) {
  if (files.length === 0) return null;
  const t = STR[lang];
  return (
    <DeckInfoRow label={t.targetFilesLabel}>
      {files.length <= 1 ? (
        <p className="break-all">{files[0] ?? t.noRecord}</p>
      ) : (
        <ul className="space-y-0.5">
          {files.map((f, i) => (
            <li key={`${f}-${i}`} className="break-all">{f}</li>
          ))}
        </ul>
      )}
    </DeckInfoRow>
  );
}

// The deck card's 「進めると」 block: an independent area with a pale
// teal background so what 進める does is readable at a glance.
function ProceedBox({ body, lang }: { body: string; lang: Lang }) {
  return (
    <div className="mt-3 rounded-lg px-3.5 py-3" style={{ background: "color-mix(in srgb, var(--accent) 13%, var(--surface))" }}>
      <p className="text-sm font-bold text-[var(--accent)]">{STR[lang].proceedLabel}</p>
      <p className="mt-1 text-sm leading-6 text-[var(--text)]">{body}</p>
    </div>
  );
}

function FileTable({ files, lang, tz }: { files: FileStat[]; lang: Lang; tz?: string | null }) {
  const t = STR[lang];
  const totalBytes = files.reduce((s, f) => s + f.bytes, 0);
  const totalChars = files.reduce((s, f) => s + f.chars, 0);
  return (
    <div className="overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)]">
      <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 border-b border-[var(--border)] px-4 py-2 text-[11px] text-[var(--dim)] sm:grid-cols-[1fr_auto_auto_auto_auto]">
        <span>{t.fileHeader}</span><span className="text-right">{t.sizeHeader}</span><span className="text-right">{t.charsHeader}</span>
        <span className="hidden text-right sm:block">{t.linesHeader}</span><span className="hidden text-right sm:block">{t.updatedHeader}</span>
      </div>
      {files.map((f) => (
        <div key={f.name} className="grid grid-cols-[1fr_auto_auto] items-baseline gap-x-3 border-b border-[var(--border)] px-4 py-2.5 sm:grid-cols-[1fr_auto_auto_auto_auto]">
          <span className={`num text-sm break-all ${f.name === "MEMORY.md" ? "font-bold text-[var(--accent)]" : "text-[var(--text)]"}`}>{f.name}</span>
          <span className="num text-right text-sm text-[var(--text)]">{fmt(f.bytes, lang)}</span>
          <span className="num text-right text-sm text-[var(--dim)]">{fmt(f.chars, lang)}</span>
          <span className="num hidden text-right text-sm text-[var(--dim)] sm:block">{fmt(f.lines, lang)}</span>
          <span className="num hidden text-right text-xs text-[var(--dim)] sm:block">{f.updatedAt ? fmtDateTime(f.updatedAt, lang, tz) : "—"}</span>
        </div>
      ))}
      <div className="grid grid-cols-[1fr_auto_auto] items-baseline gap-x-3 bg-[var(--surface2)] px-4 py-2.5 sm:grid-cols-[1fr_auto_auto_auto_auto]">
        <span className="text-sm font-bold text-[var(--text)]">{t.totalLabel}</span>
        <span className="num text-right text-sm font-bold text-[var(--text)]">{fmt(totalBytes, lang)}</span>
        <span className="num text-right text-sm font-bold text-[var(--text)]">{fmt(totalChars, lang)}</span>
        <span className="hidden sm:block" />
        <span className="hidden sm:block" />
      </div>
    </div>
  );
}

// Human-readable rendering of a stored cron schedule_key. Only the
// forms the brief names are converted; anything else is shown as the
// original string rather than guessed at.
function formatSchedule(raw: string, lang: Lang): string {
  const t = STR[lang];
  const s = raw.trim();
  const interval = s.match(/^interval@(\d+)([smh])$/);
  if (interval) {
    const value = Number(interval[1]);
    const unit = interval[2];
    if (unit === "m") return t.everyMinutes(fmt(value, lang));
    if (unit === "s") return t.everySeconds(fmt(value, lang));
    if (unit === "h") {
      if (value >= 24 && value % 24 === 0) return t.everyDays(fmt(value / 24, lang));
      return t.everyHours(fmt(value, lang));
    }
  }
  const daily = s.match(/^daily@(\d{2}):(\d{2})(?::\d{2})?$/);
  if (daily) {
    const [, dh = "", dm = ""] = daily;
    return t.dailyAt(dh, dm);
  }
  const runonce = s.match(/^runonce@(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (runonce) {
    const [, ry = "", rm = "", rd = "", rh = "", rn = ""] = runonce;
    return t.runonceAt(`${ry}/${rm}/${rd}`, `${rh}:${rn}`);
  }
  return raw;
}

// The システム診断の自動更新 line: a daily morning schedule reads as
// 「毎朝 HH:MMごろ」; anything else falls back to formatSchedule.
function diagnosisAutoScheduleLabel(raw: string | null, lang: Lang): string {
  const t = STR[lang];
  if (!raw) return t.autoScheduleDefault;
  const daily = raw.trim().match(/^daily@(\d{2}):(\d{2})(?::\d{2})?$/);
  if (daily) {
    const [, dh = "", dm = ""] = daily;
    const hour = Number(dh);
    return hour < 12 ? t.autoScheduleMorning(dh, dm) : t.autoScheduleDaily(dh, dm);
  }
  return formatSchedule(raw, lang);
}

// One foldable row inside 詳細・棚卸し: bordered row, chevron on the
// left, neutral-gray summary on the right. All rows start closed so
// only the information the user asks for is expanded.
function InventorySection({ title, summary, children, lang }: { title: string; summary?: string; children: ReactNode; lang: Lang }) {
  const [open, setOpen] = useState(false);
  const t = STR[lang];
  return (
    <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface2)]">
      <button type="button" aria-label={open ? t.closeSection(title) : t.openSection(title)} aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 px-4 py-3 text-left">
        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--dim)] transition-transform duration-200" style={{ transform: open ? "rotate(90deg)" : undefined }} aria-hidden="true" />
        <span className="text-sm font-bold text-[var(--text)]">{title}</span>
        {summary && <span className="num ml-auto shrink-0 pl-2 text-xs text-[var(--dim)]">{summary}</span>}
      </button>
      {open && <div className="border-t border-[var(--border)] px-4 py-3">{children}</div>}
    </div>
  );
}

// Borderless fold for the system cron tasks at the bottom of 定期タスク.
function SystemCronFold({ items, lang }: { items: Payload["cronSystem"]; lang: Lang }) {
  const [open, setOpen] = useState(false);
  const t = STR[lang];
  return (
    <div className="mt-4">
      <button type="button" aria-label={open ? t.systemCronClose : t.systemCronToggle} aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex items-center gap-1 text-xs font-bold text-[var(--dim)]">
        <ChevronRight className="h-4 w-4 shrink-0 transition-transform duration-200" style={{ transform: open ? "rotate(90deg)" : undefined }} aria-hidden="true" />
        {t.systemCronToggle}
      </button>
      {open && (
        <div className="mt-2 space-y-1">
          {items.map((c) => (
            <div key={c.id} className="flex items-baseline justify-between gap-3">
              <span className="num truncate text-xs text-[var(--dim)]">{c.id}{t.systemCronSuffix}</span>
              <span className="num shrink-0 text-xs text-[var(--dim)]">{formatSchedule(c.schedule, lang)}</span>
            </div>
          ))}
          {items.length === 0 && <p className="text-xs text-[var(--dim)]">{t.systemCronNone}</p>}
        </div>
      )}
    </div>
  );
}

// メモリファイルの参照・編集 (reform A, stage 2): the file list comes
// from the latest measurement only (payload.memoryFiles). For snapshots
// saved before that field existed, derive the same subsets the server
// derives for its allowlist — system files, side-chat memories, daily
// logs, bank files (people/groups file names are not recorded in old
// snapshots, so they join the list at the next measurement).
type MemoryFileEntryView = {
  fileId: string;
  path: string;
  category: "canonical" | "derived" | "reference";
  bytes: number;
  chars: number;
  updatedAt: string | null;
};

function deriveMemoryFiles(p: Payload): MemoryFileEntryView[] {
  if (p.memoryFiles && p.memoryFiles.length > 0) return p.memoryFiles;
  const entries: MemoryFileEntryView[] = [];
  for (const f of p.systemFiles) {
    entries.push({ fileId: f.name, path: f.name, category: "canonical", bytes: f.bytes, chars: f.chars, updatedAt: f.updatedAt ?? null });
  }
  for (const m of p.checklist?.sideChatMemories ?? []) {
    if (!m.chatId) continue;
    const id = `side-chats/${m.chatId}/MEMORY.md`;
    entries.push({ fileId: id, path: id, category: "canonical", bytes: m.bytes, chars: m.chars, updatedAt: null });
  }
  for (const l of p.dailyLogs) {
    const id = `memory/${l.date}.md`;
    entries.push({ fileId: id, path: id, category: "derived", bytes: l.bytes, chars: l.chars, updatedAt: null });
  }
  for (const b of p.bankFiles) {
    const id = `memory/bank/${b.name}`;
    entries.push({ fileId: id, path: id, category: "derived", bytes: b.bytes, chars: b.chars, updatedAt: null });
  }
  return entries;
}

// メモリファイルの直接編集 (reform A, stage 3): the SHA-256 of the
// edited text, computed in the browser over the exact textarea value.
// The save task writes the text to a temp file and refuses to touch
// the target unless the temp file's hash equals this value, so any
// corruption in the hand-off aborts the save instead of writing
// altered text.
async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// Line-based diff for the mandatory pre-save confirmation. LCS over
// lines; returns null when the inputs are too large for the DP table,
// in which case the confirmation falls back to a summary (added /
// removed line counts) instead of pretending to show a full diff.
type DiffLine = { type: "same" | "add" | "del"; text: string };

function computeLineDiff(oldText: string, newText: string): DiffLine[] | null {
  const a = oldText.split("\n");
  const b = newText.split("\n");
  if (a.length * b.length > 4_000_000) return null;
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      const row = dp[i]!;
      const next = dp[i + 1]!;
      row[j] = a[i] === b[j] ? next[j + 1]! + 1 : Math.max(next[j]!, row[j + 1]!);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ type: "same", text: a[i]! });
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      out.push({ type: "del", text: a[i]! });
      i++;
    } else {
      out.push({ type: "add", text: b[j]! });
      j++;
    }
  }
  while (i < m) {
    out.push({ type: "del", text: a[i]! });
    i++;
  }
  while (j < n) {
    out.push({ type: "add", text: b[j]! });
    j++;
  }
  return out;
}

// Renders the diff with long unchanged runs collapsed: three context
// lines around each change, everything else folded into one separator
// row per run, so a small edit in a large file stays readable.
function DiffView({ diff, lang }: { diff: DiffLine[]; lang: Lang }) {
  const t = STR[lang];
  const CONTEXT = 3;
  const changed = diff.map((l, idx) => (l.type !== "same" ? idx : -1)).filter((v) => v >= 0);
  const shown = new Set<number>();
  for (const idx of changed) {
    for (let k = Math.max(0, idx - CONTEXT); k <= Math.min(diff.length - 1, idx + CONTEXT); k++) {
      shown.add(k);
    }
  }
  const rows: ReactNode[] = [];
  let hidden = 0;
  diff.forEach((line, idx) => {
    if (!shown.has(idx)) {
      hidden++;
      return;
    }
    if (hidden > 0) {
      rows.push(
        <p key={`fold-${idx}`} className="px-3 py-1 text-[11px] text-[var(--dim)]">{t.diffFolded(fmt(hidden, lang))}</p>,
      );
      hidden = 0;
    }
    rows.push(
      <p
        key={idx}
        className={`whitespace-pre-wrap break-all px-3 py-0.5 ${
          line.type === "add"
            ? "bg-[var(--accent-dim)] text-[var(--text)]"
            : line.type === "del"
              ? "bg-[#3d1a1a] text-[var(--text)]"
              : "text-[var(--dim)]"
        }`}
      >
        <span aria-hidden="true" className="select-none">{line.type === "add" ? "+ " : line.type === "del" ? "- " : "  "}</span>
        {line.text === "" ? " " : line.text}
      </p>,
    );
  });
  if (hidden > 0) {
    rows.push(
      <p key="fold-end" className="px-3 py-1 text-[11px] text-[var(--dim)]">{t.diffFolded(fmt(hidden, lang))}</p>,
    );
  }
  return (
    <div className="num max-h-[50vh] overflow-auto rounded-lg border border-[var(--border)] bg-[var(--surface2)] py-1.5 text-xs leading-5">
      {rows}
    </div>
  );
}

// One project card: a long description is clamped to about three lines
// and expands in place on tap. The original text is never rewritten —
// only its display is shortened.
function ProjectItem({ project, lang }: { project: Payload["projects"][number]; lang: Lang }) {
  const [expanded, setExpanded] = useState(false);
  const t = STR[lang];
  const isLong = project.description.length > 120;
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
      <p className="text-sm font-bold text-[var(--text)]">{project.title}</p>
      <p className="num mt-0.5 text-[11px] text-[var(--dim)]">{project.slug}</p>
      {project.description && (
        <>
          <p className={`mt-1 text-xs leading-5 text-[var(--dim)] ${expanded ? "" : "line-clamp-3"}`}>{project.description}</p>
          {isLong && (
            <button type="button" aria-label={t.projectExpandAria(project.title, expanded)} aria-expanded={expanded} onClick={() => setExpanded((v) => !v)} className="mt-1 text-[11px] font-bold text-[var(--accent)]">
              {expanded ? t.projectCollapse : t.projectExpand}
            </button>
          )}
        </>
      )}
    </div>
  );
}

// JP / EN segmented toggle. The selection is stored server-side
// (setLanguage → meta ui_lang) and comes back in getDashboard's lang,
// so it survives reloads; the override state below only covers the
// moment between the tap and the refetch.
function LangToggle({ lang, onChange }: { lang: Lang; onChange: (l: Lang) => void }) {
  const t = STR[lang];
  return (
    <div className="inline-flex shrink-0 overflow-hidden rounded-lg border border-[var(--border)]" role="group" aria-label={t.languageGroupLabel}>
      {(["jp", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-label={l === "jp" ? "日本語" : "English"}
          aria-pressed={lang === l}
          onClick={() => onChange(l)}
          className={`px-3 py-1.5 text-xs font-bold ${lang === l ? "bg-[var(--accent)] text-[#06251f]" : "text-[var(--dim)]"}`}
        >
          {l === "jp" ? "JP" : "EN"}
        </button>
      ))}
    </div>
  );
}

export function App() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [langOverride, setLangOverride] = useState<Lang | null>(null);
  // The current view and the open memory file are restored from
  // sessionStorage (bug fix, 2026-12-11): when a fetch task finishes,
  // its save action invalidates every query, and on the phone that
  // re-render / remount cycle used to reset this state the moment the
  // body arrived, closing the file view and dropping the user back
  // to the list. Persisting the view + selection for the session lets
  // an open file survive data updates, refetches, and even a WebView
  // reload; the fetched body itself lives server-side, so after a
  // reload it is simply re-read and shown again.
  const VIEW_KEY = "sisutemuzhen-duan:view";
  const [view, setView] = useState<"main" | "maintenance" | "memoryFiles">(() => {
    try {
      const v = sessionStorage.getItem(VIEW_KEY);
      return v === "maintenance" || v === "memoryFiles" ? v : "main";
    } catch {
      return "main";
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(VIEW_KEY, view);
    } catch {
      // Storage unavailable: in-memory state still works for the session.
    }
  }, [view]);
  // Scroll-position restore for the main view: the entry row sits deep
  // in the main view, so opening the management view saves the main
  // view's scroll offset (sessionStorage, so it survives the view
  // switch) and returning restores it once the main view has rendered
  // again. The management view itself always opens at the top.
  // The page does not scroll on the window: the SDK makes the
  // generated root element ([data-generated-space-root], position:
  // fixed; overflow: auto) the scroll container, and that element
  // survives view switches — so a scroll offset left over from the
  // main view is still in effect when a sub view opens, and
  // window.scrollTo / window.scrollY never touch it. All scroll
  // save / restore / reset below therefore drives the root element
  // (falling back to the window when the root is absent).
  const scrollRoot = () =>
    document.querySelector<HTMLElement>("[data-generated-space-root]");
  const currentScrollY = () => scrollRoot()?.scrollTop ?? window.scrollY;
  const scrollPageTo = (y: number) => {
    const root = scrollRoot();
    if (root) root.scrollTop = y;
    window.scrollTo(0, y);
  };
  const MAIN_SCROLL_KEY = "sisutemuzhen-duan:main-scroll-y";
  const openMaintenance = () => {
    try {
      sessionStorage.setItem(MAIN_SCROLL_KEY, String(currentScrollY()));
    } catch {
      // Storage unavailable: the view switch still works, only the
      // scroll restore is skipped.
    }
    setView("maintenance");
  };
  const openMemoryFiles = () => {
    try {
      sessionStorage.setItem(MAIN_SCROLL_KEY, String(currentScrollY()));
    } catch {
      // Storage unavailable: the view switch still works, only the
      // scroll restore is skipped.
    }
    setView("memoryFiles");
  };
  useEffect(() => {
    if (view !== "main") {
      // Open the management / memory-file views at the top. The entry
      // point sits deep in the main view, and the scroll container is
      // shared across views, so the main view's large scroll offset
      // is still in effect at the switch; a one-shot reset can also
      // be overridden while the new view's layout is still settling.
      // Re-assert the top with the same retry pattern the main-view
      // restore uses (immediate + requestAnimationFrame + a short
      // delay), so the top still wins once layout settles.
      const toTop = () => scrollPageTo(0);
      toTop();
      const raf = requestAnimationFrame(toTop);
      const timer = setTimeout(toTop, 150);
      return () => {
        cancelAnimationFrame(raf);
        clearTimeout(timer);
      };
    }
    let saved: string | null = null;
    try {
      saved = sessionStorage.getItem(MAIN_SCROLL_KEY);
    } catch {
      saved = null;
    }
    if (saved == null) return;
    try {
      sessionStorage.removeItem(MAIN_SCROLL_KEY);
    } catch {
      // ignore: a stale value would only restore once more
    }
    const y = Number(saved);
    if (!Number.isFinite(y) || y <= 0) return;
    const restore = () => scrollPageTo(y);
    const raf = requestAnimationFrame(restore);
    // The chart and sections can still be settling into their final
    // height right after the switch; retry once shortly after.
    const timer = setTimeout(restore, 150);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [view]);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  // 「相談文をコピー」: read-only. The host SDK (@hatch/space-sdk client) exposes
  // no side-chat navigation / deep-link / draft-passing API (verified in
  // its type declarations and runtime: the only parent-frame bridges are
  // action auth-refresh and space-unavailable notices), so the button
  // copies the consultation text. The text is self-contained, so the user
  // can paste it into any chat to consult. It calls no server action and
  // changes no record.
  //
  // Feedback is rendered INLINE in the card whose button was pressed.
  // Previously the only feedback was the page-top notice and a panel
  // rendered directly under the header, while the buttons sit deep in
  // the diagnosis / maintenance sections — a tap far down the page
  // changed nothing in the user's viewport, on phone and PC alike.
  const [consultResult, setConsultResult] = useState<{ key: string; copied: boolean; text: string } | null>(null);
  const consultKey = (item: OutOfScopeItem) => `${item.title}::${item.matter ?? item.title}`;
  const consult = async (item: OutOfScopeItem) => {
    const text = buildConsultationText(item, lang);
    const key = consultKey(item);
    const copied = await copyTextToClipboard(text);
    setConsultResult({ key, copied, text });
    setNotice(copied ? t.consultCopiedNotice : t.consultCopyFailedNotice);
  };
  // Inline feedback for one item's card: a confirmation line when the
  // copy succeeded, or the consultation text itself (for manual copying)
  // when it did not. Rendered directly under the pressed button.
  const consultFeedback = (item: OutOfScopeItem) => {
    if (!consultResult || consultResult.key !== consultKey(item)) return null;
    if (consultResult.copied) {
      return (
        <p role="status" className="mt-2 text-xs font-bold leading-5 text-[var(--accent)]">
          {t.consultCopiedInline}
        </p>
      );
    }
    return (
      <div className="mt-2 rounded-lg border border-[var(--amber)] bg-[var(--surface2)] px-3 py-2.5">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-bold leading-5 text-[var(--amber)]">{t.consultCopyFailedInline}</p>
          <button type="button" aria-label={t.consultCloseAria} onClick={() => setConsultResult(null)} className="shrink-0 rounded-md border border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--dim)]">{t.close}</button>
        </div>
        <textarea readOnly aria-label={t.consultTextAria} value={consultResult.text} rows={10} className="num mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs leading-5 text-[var(--text)]" />
      </div>
    );
  };
  // 「有効化の指示文をコピー」 for サイドチャットのメモリ未有効 items: same read-only
  // pattern as the consultation copy — no server action, no record
  // changes — with the success/failure feedback rendered inline directly
  // under the pressed button, in both the main and maintenance views.
  const [enableResult, setEnableResult] = useState<{ key: string; copied: boolean; text: string } | null>(null);
  const copyEnableInstruction = async (item: OutOfScopeItem, rooms: { chatId: string; name: string }[]) => {
    const text = buildEnableInstructionText(roomMemoryChatName(item, rooms, lang), lang);
    const key = consultKey(item);
    const copied = await copyTextToClipboard(text);
    setEnableResult({ key, copied, text });
    setNotice(copied ? t.enableCopiedNotice : t.enableCopyFailedNotice);
  };
  const enableFeedback = (item: OutOfScopeItem) => {
    if (!enableResult || enableResult.key !== consultKey(item)) return null;
    if (enableResult.copied) {
      return (
        <p role="status" className="mt-2 text-xs font-bold leading-5 text-[var(--accent)]">
          {t.enableCopiedInline}
        </p>
      );
    }
    return (
      <div className="mt-2 rounded-lg border border-[var(--amber)] bg-[var(--surface2)] px-3 py-2.5">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-bold leading-5 text-[var(--amber)]">{t.enableCopyFailedInline}</p>
          <button type="button" aria-label={t.enableCloseAria} onClick={() => setEnableResult(null)} className="shrink-0 rounded-md border border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--dim)]">{t.close}</button>
        </div>
        <textarea readOnly aria-label={t.enableTextAria} value={enableResult.text} rows={8} className="num mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs leading-5 text-[var(--text)]" />
      </div>
    );
  };
  const q = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.getDashboard({}),
    refetchInterval: (query) => (query.state.data?.refreshing ? 12000 : 60000),
  });
  // Start notices （開始しました) are transient: they describe a run
  // that is still in flight. The header renders the notice only while
  // NOT busy, so a start notice left in place resurfaces the moment
  // the run finishes and the buttons re-enable — the exact stale
  // 「計測と診断を開始しました」 message reported after a completed
  // update. Record each successful start here (with the dashboard
  // watermarks from just before it) so the completion effect below
  // can swap that notice for a completion message — or drop it when
  // the run was lost and the task-failure banner takes over — as soon
  // as the run is observed finished. Notices from any other action
  // are untouched: the swap only fires while the current notice is
  // still this start's own message.
  const pendingStartRef = useRef<{
    kind: "measurement" | "repair";
    message: string;
    baselineMeasuredAt: string | null;
    baselineRepairedAt: string | null;
  } | null>(null);
  const startOptionsFor = (kind: "measurement" | "repair") => ({
    onSuccess: (r: { started: boolean; message: string }) => {
      if (r.started) {
        const current = queryClient.getQueryData<Dashboard>(["dashboard"]);
        pendingStartRef.current = {
          kind,
          message: r.message,
          baselineMeasuredAt: current?.measuredAt ?? null,
          baselineRepairedAt: current?.lastRepair?.repairedAt ?? null,
        };
      }
      setNotice(r.message);
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e: unknown) => { setNotice(e instanceof Error ? e.message : t.errStart); },
  });
  const measure = useMutation({ mutationFn: async () => await api.refreshMeasurement({}), ...startOptionsFor("measurement") });
  const repair = useMutation({ mutationFn: async () => await api.runRepair({}), ...startOptionsFor("repair") });
  const agreeNoFix = useMutation({
    mutationFn: async (item: FixableItem) =>
      await api.agreeDoNotFixFixableItem({
        title: item.title,
        files: item.files,
        matter: item.matter ?? item.title,
      }),
    onSuccess: (r: { ok: boolean; message: string }) => {
      setNotice(r.message);
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e: unknown) => {
      setNotice(e instanceof Error ? e.message : t.errAgree);
    },
  });
  const excludeOutOfScope = useMutation({
    mutationFn: async (item: OutOfScopeItem) =>
      await api.excludeOutOfScopeItem({
        title: item.title,
        files: item.files ?? [],
        matter: item.matter ?? item.title,
      }),
    onSuccess: (r: { ok: boolean; message: string }) => {
      setNotice(r.message);
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e: unknown) => {
      setNotice(e instanceof Error ? e.message : t.errExclude);
    },
  });
  // 「今回限り自動修正の対象にする」 toggle for out-of-scope items that
  // carry a fix plan. Server-side state only (meta promoted_items, bound
  // to the displayed diagnosis): the response re-fetches the dashboard,
  // so the chip and the repair eligibility update from the view.
  const promoteToggle = useMutation({
    mutationFn: async (item: OutOfScopeItem) =>
      await api.togglePromoteOutOfScopeItem({
        title: item.title,
        files: item.files ?? [],
        matter: item.matter ?? item.title,
      }),
    onSuccess: (r: { ok: boolean; message: string }) => {
      setNotice(r.message);
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e: unknown) => {
      setNotice(e instanceof Error ? e.message : t.errPromote);
    },
  });
  type ExcludedItemView = Dashboard["excludedItems"][number];
  const restoreExcluded = useMutation({
    mutationFn: async (item: ExcludedItemView) =>
      await api.restoreExcludedItem({
        id: item.id,
        title: item.title,
        files: item.files,
        matter: item.matter,
      }),
    onSuccess: (r: { ok: boolean; message: string }) => {
      setNotice(r.message);
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e: unknown) => {
      setNotice(e instanceof Error ? e.message : t.errRestore);
    },
  });
  // メモリファイルの参照・編集: opening a file starts the fetch task;
  // the content query polls while the fetch is pending. The fetched
  // body is displayed as data only. Editing (stage 3) is layered on
  // top of the fetched record below — canonical files only, and only
  // when the exact full text was fetched.
  const SELECTED_FILE_KEY = "sisutemuzhen-duan:selected-file";
  const SELECTED_ENTRY_KEY = "sisutemuzhen-duan:selected-entry";
  // Save tracking survives a reload (transition matrix S-2,
  // 2026-12-12). While a save is tracked, its state — target file,
  // editId, phase, draft, edit base, the pending-check registration
  // inputs, and after the commit the committed result + file meta —
  // is mirrored into sessionStorage (see the persistence effect by
  // the edit state below). A reload during a save used to lose all
  // of it: the server-side save still finished and was recorded,
  // but the client had no editId left to poll, and a failed /
  // conflicted / unverifiable save lost the draft and its recovery
  // paths with it. Restoring the tracking here reconnects the
  // result polling in the save file's panel, so the done panel —
  // including the draft copy, conflict rebase and result-unknown
  // paths — comes back exactly as if no reload had happened. While
  // a restored tracking exists the phase stays "saving" / "done",
  // so the single-save rule holds across reloads too: no second
  // save can start from this client, and the server refuses one
  // regardless (requestMemoryFileEdit's in-flight check).
  const SAVE_TRACKING_KEY = "sisutemuzhen-duan:save-tracking";
  type PersistedSaveTracking = {
    fileId: string;
    entry: MemoryFileEntryView | null;
    editId: string;
    phase: "saving" | "done";
    draft: string;
    editBase: { content: string; sha256: string } | null;
    registerPc: boolean;
    pcKind: "correction" | "transition" | "invalidation" | "retirement";
    pcTarget: string;
    pcOld: string;
    pcNew: string;
    saveCommit: SaveCommit | null;
    committedFileMeta: CommittedFileMeta | null;
  };
  const restoredSaveRef = useRef<PersistedSaveTracking | null | undefined>(undefined);
  if (restoredSaveRef.current === undefined) {
    restoredSaveRef.current = ((): PersistedSaveTracking | null => {
      try {
        const raw = sessionStorage.getItem(SAVE_TRACKING_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<PersistedSaveTracking>;
        if (
          typeof parsed.fileId !== "string" ||
          typeof parsed.editId !== "string" ||
          (parsed.phase !== "saving" && parsed.phase !== "done") ||
          typeof parsed.draft !== "string" ||
          (parsed.editBase != null &&
            (typeof parsed.editBase !== "object" ||
              typeof parsed.editBase.content !== "string" ||
              typeof parsed.editBase.sha256 !== "string"))
        ) {
          return null;
        }
        const commit = parsed.phase === "done" ? (parsed.saveCommit ?? null) : null;
        return {
          fileId: parsed.fileId,
          entry: parsed.entry ?? null,
          editId: parsed.editId,
          // A "done" phase without its committed result cannot
          // render the done panel; fall back to "saving" so the
          // result poll re-derives and re-commits the outcome.
          phase: parsed.phase === "done" && commit ? "done" : "saving",
          draft: parsed.draft,
          editBase: parsed.editBase ?? null,
          registerPc: parsed.registerPc === true,
          pcKind:
            parsed.pcKind === "transition" || parsed.pcKind === "invalidation" || parsed.pcKind === "retirement"
              ? parsed.pcKind
              : "correction",
          pcTarget: typeof parsed.pcTarget === "string" ? parsed.pcTarget : "",
          pcOld: typeof parsed.pcOld === "string" ? parsed.pcOld : "",
          pcNew: typeof parsed.pcNew === "string" ? parsed.pcNew : "",
          saveCommit: commit,
          committedFileMeta: parsed.committedFileMeta ?? null,
        };
      } catch {
        return null;
      }
    })();
  }
  const restoredSave = restoredSaveRef.current;
  const [selectedFileId, setSelectedFileId] = useState<string | null>(() => {
    // A restored save tracking pins the selection to the save's own
    // file: the panel that reconnects the polling is that file's.
    if (restoredSave) return restoredSave.fileId;
    try {
      return sessionStorage.getItem(SELECTED_FILE_KEY);
    } catch {
      return null;
    }
  });
  // Snapshot of the list entry as it stood when the user opened the
  // file. The detail panel renders from this snapshot (falling back
  // to it whenever the live list no longer contains the file), NOT
  // from a find() over the latest dashboard payload alone: a
  // re-measurement or repair snapshot landing while the fetch task
  // runs replaces that payload, and a find() that momentarily misses
  // used to unmount the panel — the reported "closes the instant the
  // body is shown" bug.
  const [selectedEntry, setSelectedEntry] = useState<MemoryFileEntryView | null>(() => {
    if (restoredSave?.entry) return restoredSave.entry;
    try {
      const raw = sessionStorage.getItem(SELECTED_ENTRY_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as MemoryFileEntryView;
      return typeof parsed?.fileId === "string" && typeof parsed?.path === "string" ? parsed : null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    try {
      if (selectedFileId) sessionStorage.setItem(SELECTED_FILE_KEY, selectedFileId);
      else sessionStorage.removeItem(SELECTED_FILE_KEY);
      if (selectedEntry) sessionStorage.setItem(SELECTED_ENTRY_KEY, JSON.stringify(selectedEntry));
      else sessionStorage.removeItem(SELECTED_ENTRY_KEY);
    } catch {
      // Storage unavailable: in-memory state still works for the session.
    }
  }, [selectedFileId, selectedEntry]);
  // File-list pane visibility (two-pane layout, 2026-12-12): on wide
  // screens the list is always the left pane; on narrow screens it is
  // an overlay drawer opened and closed with a button, and choosing a
  // file closes it so the editor side takes the full width. The
  // open/closed choice is kept in sessionStorage, in the same style
  // as the view + selection state above, so it survives the remounts
  // and reloads the fetch-save cycle causes. It only drives the
  // narrow layout's classes; the wide layout ignores it.
  const MF_LIST_OPEN_KEY = "sisutemuzhen-duan:mf-list-open";
  const [mfListOpen, setMfListOpen] = useState<boolean>(() => {
    try {
      const v = sessionStorage.getItem(MF_LIST_OPEN_KEY);
      if (v === "open") return true;
      if (v === "closed") return false;
    } catch {
      // Storage unavailable: fall through to the default.
    }
    return true;
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(MF_LIST_OPEN_KEY, mfListOpen ? "open" : "closed");
    } catch {
      // Storage unavailable: in-memory state still works for the session.
    }
  }, [mfListOpen]);
  // The right (detail) pane scrolls independently of the list in the
  // two-pane layout; opening a file starts that pane at its top.
  const mfPaneRef = useRef<HTMLDivElement | null>(null);
  // How much of a fetched body is in the DOM at once. The body is
  // rendered in chunks (see CONTENT_CHUNK_CHARS at the detail panel):
  // a large body laid out in a single <pre> all at once could kill
  // the phone WebView the moment it appeared. The full string stays
  // in the query data (and, for canonical full texts, in the edit
  // base) — only the rendered amount is bounded.
  const [contentVisibleChars, setContentVisibleChars] = useState(20000);
  const requestFileContent = useMutation({
    mutationFn: async (fileId: string) => await api.requestMemoryFileContent({ fileId }),
    onSuccess: (r: { ok: boolean; message: string }) => {
      // A successful start sets no notice: the panel's own fetching
      // frame is the only "fetching" display, and it swaps to the
      // body in the single render where the held record commits.
      // Refusals (another fetch running, a save in flight, …) still
      // surface their message as a notice in the detail pane.
      if (!r.ok) setNotice(r.message);
      void queryClient.invalidateQueries({ queryKey: ["memoryFileContent"] });
    },
    onError: (e: unknown) => {
      setNotice(e instanceof Error ? e.message : t.errFetchStart);
    },
  });
  const fileContentQ = useQuery({
    queryKey: ["memoryFileContent", selectedFileId],
    queryFn: () => api.getMemoryFileContent({ fileId: selectedFileId ?? "" }),
    enabled: selectedFileId != null,
    refetchInterval: (query) => (query.state.data?.state === "pending" ? 4000 : false),
  });
  // Held display record for the detail panel (flash suppression).
  // The panel never renders a freshly arrived record directly: when
  // the fetch task saves, the save action invalidates every query,
  // so the record becoming visible and a whole-screen refetch wave
  // land back to back — rendering the record the moment it arrived
  // flashed the body in, then repainted it again as the wave passed.
  // Instead, a terminal candidate (ready / failed) is committed to
  // `heldContent` only once things have settled: both the content
  // query and the dashboard query idle, and the candidate unchanged
  // for a short quiet period. The meta lines and the body then swap
  // in together, exactly once. Until a record is committed for the
  // open file, the panel keeps its frame at a reserved height with
  // the fetching note inside; when the SAME file is refetched, the
  // previously committed record stays on screen until the new one
  // commits, so the body never blinks back to the fetching line.
  // The 4-second polling above is unchanged — only what the panel
  // displays is gated.
  type HeldContent = {
    fileId: string;
    key: string;
    state: "ready" | "failed";
    record: MemoryFileContentRecordView | null;
  };
  const [heldContent, setHeldContent] = useState<HeldContent | null>(null);
  // The live candidate, still behind the fileId guard: a record that
  // does not belong to the open file is never a display candidate.
  const liveContentRecord =
    fileContentQ.data?.record && fileContentQ.data.record.fileId === selectedFileId
      ? fileContentQ.data.record
      : null;
  const liveContentState = fileContentQ.data?.state ?? null;
  const liveTerminalState =
    liveContentState === "ready" || liveContentState === "failed" ? liveContentState : null;
  const candidateKey =
    liveTerminalState != null
      ? `${selectedFileId ?? ""}|${liveTerminalState}|${liveContentRecord?.fetchedAt ?? ""}|${liveContentRecord?.sha256 ?? ""}`
      : null;
  useEffect(() => {
    if (selectedFileId == null) {
      setHeldContent(null);
      return;
    }
    if (liveContentState === "none") {
      // No stored record and no fetch in flight: nothing to hold.
      setHeldContent((h) => (h && h.fileId === selectedFileId ? null : h));
      return;
    }
    if (liveTerminalState == null || candidateKey == null) return;
    if (liveTerminalState === "ready" && !liveContentRecord) return;
    if (heldContent && heldContent.fileId === selectedFileId && heldContent.key === candidateKey) return;
    // Wait for the save's invalidation wave to finish before the
    // quiet period even starts; the effect re-runs when either
    // query's fetching flag flips back to idle.
    if (fileContentQ.isFetching || q.isFetching) return;
    const timer = setTimeout(() => {
      setHeldContent({
        fileId: selectedFileId,
        key: candidateKey,
        state: liveTerminalState,
        record: liveContentRecord,
      });
    }, 700);
    return () => clearTimeout(timer);
  }, [
    selectedFileId,
    liveContentState,
    liveTerminalState,
    liveContentRecord,
    candidateKey,
    fileContentQ.isFetching,
    q.isFetching,
    heldContent,
  ]);
  // メモリファイルの直接編集 (reform A, stage 3). The edit base is the
  // fetched record exactly as it stood when the file was opened (full
  // text + its SHA-256); the draft lives only in this state, so an
  // aborted or unverifiable save never loses the user's text — it
  // stays in the editor and can be copied out. Phases: view → editing
  // → confirm (diff) → saving (poll the result) → done. Changing the
  // text after the diff means going back to editing, which forces a
  // fresh confirmation.
  type MemoryEditPhase = "view" | "editing" | "confirm" | "saving" | "done";
  const [editPhase, setEditPhase] = useState<MemoryEditPhase>(() => restoredSave?.phase ?? "view");
  const [editBase, setEditBase] = useState<{ content: string; sha256: string } | null>(() => restoredSave?.editBase ?? null);
  const [draft, setDraft] = useState(() => restoredSave?.draft ?? "");
  const [editId, setEditId] = useState<string | null>(() => restoredSave?.editId ?? null);
  // Save-completion commit (one-shot display swap, 2026-12-12). The
  // result poll reaching a terminal state (done / none) does NOT flip
  // the phase by itself: the terminal result is held as a candidate
  // (see the commit-gate effect below) and committed — phase, result
  // panel, edit-records list and the saved file's list meta all in
  // one render — only once the related refetches have settled, the
  // same idea as the heldContent gate for the fetch flow.
  // `saveCommit` is what the done panel renders; `committedFileMeta`
  // carries the saved file's post-save size from the result record
  // (afterBytes / savedAt) so the file list and the done panel never
  // show disagreeing sizes in an intermediate render. It stays in
  // force until a newer measurement replaces the displayed snapshot.
  type SaveCommit = {
    editId: string;
    missing: boolean;
    record: MemoryFileEditRecordView | null;
  };
  const [saveCommit, setSaveCommit] = useState<SaveCommit | null>(() => restoredSave?.saveCommit ?? null);
  type CommittedFileMeta = {
    fileId: string;
    bytes: number;
    chars: number | null;
    updatedAt: string | null;
    baseMeasuredAt: string | null;
  };
  const [committedFileMeta, setCommittedFileMeta] = useState<CommittedFileMeta | null>(() => restoredSave?.committedFileMeta ?? null);
  const [saveRequestError, setSaveRequestError] = useState<string | null>(null);
  const [draftCopied, setDraftCopied] = useState(false);
  // 派生層への反映確認の登録 (opt-in, default off). Only meaningful
  // for factual corrections / replacements / state transitions /
  // invalidations; the registration runs server-side only when the
  // save itself is verified, and its outcome is shown separately.
  const [registerPc, setRegisterPc] = useState(() => restoredSave?.registerPc ?? false);
  const [pcKind, setPcKind] = useState<"correction" | "transition" | "invalidation" | "retirement">(() => restoredSave?.pcKind ?? "correction");
  const [pcTarget, setPcTarget] = useState(() => restoredSave?.pcTarget ?? "");
  const [pcOld, setPcOld] = useState(() => restoredSave?.pcOld ?? "");
  const [pcNew, setPcNew] = useState(() => restoredSave?.pcNew ?? "");
  const [pcError, setPcError] = useState<string | null>(null);
  const rebaseRequestedRef = useRef(false);
  const resetEditState = () => {
    setEditPhase("view");
    setEditBase(null);
    setDraft("");
    setEditId(null);
    setSaveCommit(null);
    setSaveRequestError(null);
    setDraftCopied(false);
    setRegisterPc(false);
    setPcKind("correction");
    setPcTarget("");
    setPcOld("");
    setPcNew("");
    setPcError(null);
    rebaseRequestedRef.current = false;
  };
  const openMemoryFile = (entry: MemoryFileEntryView) => {
    // While a measurement / auto-repair run is in flight, no fetch
    // may be started from the memory-files screen either
    // (transition matrix M-1). The buttons are disabled as well;
    // the guard lives here too so no caller can start a fetch
    // during a run — it is not left to the server's refusal.
    if (busy) return;
    resetEditState();
    setContentVisibleChars(20000);
    setSelectedEntry(entry);
    setSelectedFileId(entry.fileId);
    // Choosing a file closes the narrow-screen drawer so the detail
    // pane is what shows; on wide screens the list stays visible.
    setMfListOpen(false);
    if (mfPaneRef.current) mfPaneRef.current.scrollTop = 0;
    requestFileContent.mutate(entry.fileId);
  };
  const closeMemoryFile = () => {
    resetEditState();
    setSelectedEntry(null);
    setSelectedFileId(null);
  };
  const requestEdit = useMutation({
    mutationFn: async (args: {
      fileId: string;
      editId: string;
      baseSha256: string;
      newContent: string;
      expectedNewSha256: string;
      registerPendingCheck: boolean;
      pendingCheck: { kind: "correction" | "transition" | "invalidation" | "retirement"; targetFile: string; oldText: string; newText: string } | null;
    }) => await api.requestMemoryFileEdit(args),
    onSuccess: (r: { ok: boolean; message: string }) => {
      if (r.ok) {
        setEditPhase("saving");
      } else {
        // Refused before anything was written (stale base, another
        // save in flight, …): back to the diff with the reason shown.
        setSaveRequestError(r.message);
        setEditPhase("confirm");
      }
    },
    onError: (e: unknown) => {
      setSaveRequestError(e instanceof Error ? e.message : t.errSaveStart);
      setEditPhase("confirm");
    },
  });
  const editResultQ = useQuery({
    queryKey: ["memoryFileEditResult", editId],
    queryFn: () => api.getMemoryFileEditResult({ editId: editId ?? "" }),
    enabled: editId != null && editPhase === "saving",
    // Keep polling while the outcome is not yet known — including
    // after a poll error (no data), so a failed poll can never leave
    // the panel stuck on "saving".
    refetchInterval: (query) =>
      query.state.data == null || query.state.data.state === "pending" ? 4000 : false,
  });
  const editRecordsQ = useQuery({
    queryKey: ["memoryFileEditRecords"],
    queryFn: () => api.listMemoryFileEditRecords({}),
    enabled: view === "memoryFiles",
  });
  // The records list as DISPLAYED: while a save is in flight (or its
  // terminal result is still waiting for the commit below), a record
  // for the in-flight edit is held back, so the list — and its count
  // — cannot update ahead of the done panel. At the commit the
  // filter lifts and the new record appears in the same render.
  const liveEditRecords = editRecordsQ.data?.records ?? [];
  const saveCommitted = saveCommit != null && saveCommit.editId === editId;
  const displayedEditRecords = saveCommitted
    ? liveEditRecords
    : liveEditRecords.filter((r) => r.editId !== editId);
  // Commit gate for the save result (mirrors the heldContent gate
  // for fetches). A terminal poll result (done with its record, or
  // none — the result window expired) becomes a candidate; it is
  // committed only once the related refetches have settled: the
  // edit-records query and the dashboard query idle (an errored
  // query counts as settled — isFetching is false — so no path can
  // hang on "saving"), the records list actually containing the new
  // record for a done result, and the candidate unchanged for a
  // short quiet period. The commit then flips the phase, the result
  // record, the records list (via the filter above) and the saved
  // file's list meta (via committedFileMeta) in ONE render. The
  // save action's own invalidation wave is what normally refetches
  // the records; when the poll spots "done" before that wave lands,
  // exactly one targeted refetch of the records is issued here —
  // there is no blanket re-invalidation of the content or records
  // queries on completion, and the done panel renders entirely from
  // the result record (afterSha256 / afterBytes). A body that needs
  // re-display goes through the normal fetch flow.
  const saveCandidateState =
    editPhase === "saving" ? (editResultQ.data?.state ?? null) : null;
  const saveCandidateRecord =
    saveCandidateState === "done" ? (editResultQ.data?.record ?? null) : null;
  const saveCandidateKey =
    editId != null && (saveCandidateState === "done" || saveCandidateState === "none")
      ? `${editId}|${saveCandidateState}|${saveCandidateRecord?.savedAt ?? ""}`
      : null;
  const recordsContainSave =
    saveCandidateRecord != null &&
    liveEditRecords.some((r) => r.editId === saveCandidateRecord.editId);
  const saveRecordsRefetchRef = useRef<string | null>(null);
  const editRecordsRefetchRef = useRef<() => void>(() => {});
  editRecordsRefetchRef.current = () => {
    void editRecordsQ.refetch();
  };
  useEffect(() => {
    if (editPhase !== "saving" || editId == null || saveCandidateKey == null) return;
    if (saveCommit && saveCommit.editId === editId) return;
    // Wait for the in-flight refetches to settle before the quiet
    // period even starts; the effect re-runs when a fetching flag
    // flips back to idle.
    if (editRecordsQ.isFetching || q.isFetching) return;
    if (
      saveCandidateState === "done" &&
      saveCandidateRecord != null &&
      !recordsContainSave &&
      !editRecordsQ.isError &&
      saveRecordsRefetchRef.current !== editId
    ) {
      // The poll saw "done" before the save's invalidation wave
      // refetched the records: fetch them once, then re-enter the
      // gate when that settles. If they still do not contain the
      // record afterwards, the quiet period below commits anyway —
      // the gate can never spin here forever.
      saveRecordsRefetchRef.current = editId;
      editRecordsRefetchRef.current();
      return;
    }
    const timer = setTimeout(() => {
      if (saveCandidateRecord && saveCandidateRecord.afterBytes != null) {
        setCommittedFileMeta({
          fileId: saveCandidateRecord.fileId,
          bytes: saveCandidateRecord.afterBytes,
          // For a verified save the saved text is exactly the draft,
          // so its character count is known without a refetch; other
          // outcomes leave the measured character count alone.
          chars: saveCandidateRecord.status === "saved" ? [...draft].length : null,
          updatedAt: saveCandidateRecord.status === "saved" ? saveCandidateRecord.savedAt : null,
          baseMeasuredAt: q.data?.measuredAt ?? null,
        });
      }
      setSaveCommit({
        editId,
        // state "none": the result window expired without a record —
        // the outcome is unknown, never presented as success, and
        // the draft stays put (the done panel's unknown branch).
        missing: saveCandidateState === "none",
        record: saveCandidateRecord,
      });
      setEditPhase("done");
    }, 700);
    return () => clearTimeout(timer);
  }, [
    editPhase,
    editId,
    saveCandidateKey,
    saveCandidateState,
    saveCandidateRecord,
    recordsContainSave,
    editRecordsQ.isFetching,
    editRecordsQ.isError,
    q.isFetching,
    q.data?.measuredAt,
    saveCommit,
    draft,
  ]);
  // A newer measurement supersedes the committed post-save meta: the
  // file list then shows the freshly measured values again.
  useEffect(() => {
    if (committedFileMeta && (q.data?.measuredAt ?? null) !== committedFileMeta.baseMeasuredAt) {
      setCommittedFileMeta(null);
    }
  }, [committedFileMeta, q.data?.measuredAt]);
  // Conflict re-base: after a conflict, the user asks for the latest
  // content; when the refetch lands, the editor re-opens against the
  // NEW base while the draft (their edit proposal) is preserved.
  const rebaseRecord = fileContentQ.data?.record ?? null;
  useEffect(() => {
    if (!rebaseRequestedRef.current) return;
    if (fileContentQ.data?.state !== "ready" || !rebaseRecord) return;
    if (rebaseRecord.partial || !rebaseRecord.sha256) return;
    rebaseRequestedRef.current = false;
    setEditBase({ content: rebaseRecord.content, sha256: rebaseRecord.sha256 });
    setSaveCommit(null);
    setEditId(null);
    setEditPhase("editing");
    setNotice(t.rebaseNotice);
  }, [fileContentQ.data, rebaseRecord]);
  const startSave = async () => {
    const fileId = selectedFileId;
    if (!fileId || !editBase) return;
    if (draft === editBase.content) return;
    if (registerPc) {
      if (!pcTarget || !pcOld.trim() || !pcNew.trim()) {
        setPcError(t.pcRequiredError);
        return;
      }
    }
    setPcError(null);
    setSaveRequestError(null);
    let expectedNewSha256: string;
    try {
      expectedNewSha256 = await sha256Hex(draft);
    } catch {
      setSaveRequestError(t.hashError);
      return;
    }
    const id = `edit-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    setEditId(id);
    requestEdit.mutate({
      fileId,
      editId: id,
      baseSha256: editBase.sha256,
      newContent: draft,
      expectedNewSha256,
      registerPendingCheck: registerPc,
      pendingCheck: registerPc ? { kind: pcKind, targetFile: pcTarget, oldText: pcOld, newText: pcNew } : null,
    });
  };
  // Mirror the tracked save into sessionStorage (S-2 restore,
  // see restoredSave above). Written only while a save is being
  // tracked (phase saving / done, which includes the batched
  // commit wait); any other phase clears it, so a dismissed done
  // panel, a refused start (back to confirm) or a reset leaves
  // nothing behind to resurrect.
  useEffect(() => {
    try {
      if ((editPhase === "saving" || editPhase === "done") && editId && selectedFileId) {
        const payload: PersistedSaveTracking = {
          fileId: selectedFileId,
          entry: selectedEntry,
          editId,
          phase: editPhase,
          draft,
          editBase,
          registerPc,
          pcKind,
          pcTarget,
          pcOld,
          pcNew,
          saveCommit,
          committedFileMeta,
        };
        sessionStorage.setItem(SAVE_TRACKING_KEY, JSON.stringify(payload));
      } else {
        sessionStorage.removeItem(SAVE_TRACKING_KEY);
      }
    } catch {
      // Storage unavailable: the in-memory tracking still works;
      // only the reload restore is skipped.
    }
  }, [editPhase, editId, selectedFileId, selectedEntry, draft, editBase, registerPc, pcKind, pcTarget, pcOld, pcNew, saveCommit, committedFileMeta]);
  const copyDraft = async () => {
    const copied = await copyTextToClipboard(draft);
    setDraftCopied(copied);
    if (!copied) setNotice(t.draftCopyFailedNotice);
  };
  const data = q.data;
  // UI language: the server-stored selection (getDashboard's lang,
  // default "jp") with a local override covering the tap-to-refetch
  // gap. `t` is the fixed-string table for the active language.
  const lang: Lang = langOverride ?? data?.lang ?? "jp";
  const t = STR[lang];
  // Kept timezone for every displayed datetime: the zone the server
  // recorded from the user's kept settings (getDashboard's timezone).
  // Null until a measurement records one — the fmt* helpers then fall
  // back to device-local rendering, as before.
  const tz = data?.timezone ?? null;
  const setLanguage = useMutation({
    mutationFn: async (next: Lang) => await api.setLanguage({ lang: next }),
    onMutate: (next: Lang) => {
      setLangOverride(next);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: () => {
      setLangOverride(null);
    },
  });
  const p = data?.payload ?? null;
  const busy = data?.refreshing ?? false;
  const busyType = data?.busyType ?? null;
  const anyPending = measure.isPending || repair.isPending || agreeNoFix.isPending || excludeOutOfScope.isPending || restoreExcluded.isPending || promoteToggle.isPending;
  // A tracked memory-file save — including the batched-commit wait
  // inside the "saving" phase and a tracking restored after a
  // reload — blocks starting measurement / diagnosis and
  // auto-repair (transition matrix S-1): saves are single-run by
  // design, and a measurement or repair overlapping a save would
  // race the very files being written. Going back to the main
  // screen is NOT blocked: the save keeps running in the
  // background (its polling and commit are view-independent) and
  // the main screen shows the saving banner below instead.
  const saveInFlight = editPhase === "saving";
  const controlsDisabled = busy || anyPending || saveInFlight;
  // Entering the memory-files screen stays possible while a save
  // runs — the result panel lives there — so the entry button
  // uses the busy / pending guard WITHOUT the save (M-1's guard
  // covers the busy case only).
  const entryDisabled = busy || anyPending;
  // Completion of a started run (see pendingStartRef above): the run
  // is finished when busy flips back to false, or — if that flip was
  // never observed because polling jumped straight to the new data —
  // when the watermark the run produces has moved past the baseline
  // captured at start (a new measuredAt for a measurement, a new
  // lastRepair for a repair). Replace the start notice with a
  // completion message; when the run was lost (taskFailure), drop the
  // start notice instead and let the failure banner speak.
  const prevBusyRef = useRef(false);
  const measuredAtNow = data?.measuredAt ?? null;
  const repairedAtNow = data?.lastRepair?.repairedAt ?? null;
  const taskFailureNow = data?.taskFailure ?? null;
  useEffect(() => {
    const wasBusy = prevBusyRef.current;
    prevBusyRef.current = busy;
    const pending = pendingStartRef.current;
    if (!pending) return;
    const finishedByBusy = wasBusy && !busy;
    const finishedByData =
      pending.kind === "measurement"
        ? measuredAtNow != null && measuredAtNow !== pending.baselineMeasuredAt
        : repairedAtNow != null && repairedAtNow !== pending.baselineRepairedAt;
    if (!finishedByBusy && !finishedByData) return;
    pendingStartRef.current = null;
    const failed = taskFailureNow != null;
    setNotice((cur) =>
      cur === pending.message
        ? failed
          ? null
          : pending.kind === "repair"
            ? t.repairDoneNotice
            : t.measureDoneNotice
        : cur,
    );
  }, [busy, measuredAtNow, repairedAtNow, taskFailureNow]);
  const diagnosis = data?.diagnosis ?? null;
  const repairEnabled = !controlsDisabled && (diagnosis?.canRepair ?? false);
  // Out-of-scope items promoted for the displayed diagnosis only. They
  // stay in the out-of-scope list (classification unchanged) and are
  // repaired together with the fixable items.
  const promotedItems = diagnosis?.outOfScopeItems.filter((o) => o.promoted === true) ?? [];
  // 変更内容 (fix plan) block for an out-of-scope item that carries one:
  // the same details a fixable item shows — what will change, the target
  // files, the expected size change, the impact, and how to undo it —
  // so the user can judge the promotion from the card itself.
  const fixPlanBlock = (item: OutOfScopeItem) => {
    const plan = item.fixPlan;
    if (!plan) return null;
    return (
      <div className="mt-2 rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5">
        <p className="text-xs font-bold text-[var(--text)]">{t.fixPlanTitle}</p>
        <p className="mt-1 text-xs leading-5 text-[var(--text)]">{plan.change}</p>
        <TargetFilesLine files={plan.files} lang={lang} />
        <p className="num mt-0.5 text-xs text-[var(--dim)]">{t.expectedDeltaLabel(fmtDelta(plan.expectedBytesDelta, lang))}</p>
        <p className="mt-0.5 text-xs leading-5 text-[var(--dim)]">{t.impactLabel(plan.risk)}</p>
        <p className="mt-0.5 text-xs leading-5 text-[var(--dim)]">{t.rollbackLabel(plan.rollback)}</p>
      </div>
    );
  };
  const promotedChip = (item: OutOfScopeItem) =>
    item.promoted === true ? (
      <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ color: "var(--accent)", border: "1px solid var(--accent)" }}>{t.promotedChip}</span>
    ) : null;
  // The promotion toggle: shown only on items that carry a fix plan and
  // only while the diagnosis is unused. Pressing it again before the
  // repair runs cancels the promotion.
  const promoteButton = (item: OutOfScopeItem) => {
    if (!item.fixPlan || !diagnosis || diagnosis.consumed) return null;
    const promoted = item.promoted === true;
    return (
      <button
        type="button"
        aria-label={promoted ? t.promoteCancelAria(item.title) : t.promoteAria(item.title)}
        disabled={controlsDisabled}
        onClick={() => promoteToggle.mutate(item)}
        className="rounded-md border border-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent)] disabled:opacity-40"
      >
        {promoted ? t.promoteCancel : t.promoteDo}
      </button>
    );
  };

  // ---- 判断待ちデッキ (deck mode for the 二次診断 queues) ----
  // The list view stays the default; the deck is an alternate way to
  // work through the same pending items one card at a time. Decisions
  // reset whenever a new diagnosis replaces the displayed one.
  const [diagView, setDiagView] = useState<"list" | "deck">("list");
  const [deckDecisions, setDeckDecisions] = useState<DeckDecision[]>([]);
  const [deckDiagAt, setDeckDiagAt] = useState<string | null>(null);
  useEffect(() => {
    const at = diagnosis?.diagnosedAt ?? null;
    if (at !== deckDiagAt) {
      setDeckDiagAt(at);
      setDeckDecisions([]);
    }
  }, [diagnosis?.diagnosedAt, deckDiagAt]);
  const deckExcludedItems = data?.excludedItems ?? [];
  // Items already fixed in the repair tied to the displayed diagnosis
  // are settled, not pending judgments: they must not stay in the deck
  // queue even though the diagnosis snapshot still lists them (the
  // out-of-scope list in particular keeps a promoted item after the
  // repair consumed the diagnosis, with its 進める／却下 buttons live).
  // The list view applies the same judgment (isFixedItem below): a
  // settled item is removed from both list sections too, and what was
  // done stays recorded in the repair result block instead.
  // Only status "fixed" （直しました） settles an item — "skipped"
  // （見送った） and "failed" （失敗した） items are unresolved and stay
  // in the queue. This applies to fixable and out-of-scope items alike.
  // A fix result carries only its title and the files it actually
  // changed, so an item is matched by title (the deck's own entry key
  // is title + matter) and, when the result lists files, by overlap
  // with the item's files (or its fix plan's files for a promoted
  // item): a same-title item for different files stays queued.
  const fixedResults: { title: string; fileNames: string[] }[] = [];
  const collectFixedResults = (
    results: readonly { title: string; status: string; files: readonly { name: string }[] }[] | undefined,
  ) => {
    for (const r of results ?? []) {
      if (r.status !== "fixed") continue;
      fixedResults.push({ title: r.title, fileNames: r.files.map((f) => f.name) });
    }
  };
  // fixResults embedded in the displayed snapshot belong to that
  // snapshot's own diagnosis (a repair snapshot embeds the diagnosis it
  // consumed; a measurement snapshot carries an empty list), so they
  // are tied to the displayed diagnosis by construction.
  collectFixedResults(p?.diagnosis?.fixResults);
  // The 直近の実行結果 (lastRepair) belongs to the displayed diagnosis
  // only when that diagnosis is the one the repair consumed, or when
  // the repair ran at/after this diagnosis was made; a repair result
  // left over from an older diagnosis must not hide items of a newer
  // one that happen to share a title.
  const lastRepairForDisplay = data?.lastRepair ?? null;
  if (
    lastRepairForDisplay &&
    diagnosis?.diagnosedAt &&
    (diagnosis.consumed ||
      (Number.isFinite(Date.parse(lastRepairForDisplay.repairedAt)) &&
        Date.parse(lastRepairForDisplay.repairedAt) >= Date.parse(diagnosis.diagnosedAt)))
  ) {
    collectFixedResults(lastRepairForDisplay.fixResults);
  }
  const isFixedItem = (item: FixableItem | OutOfScopeItem): boolean => {
    if (fixedResults.length === 0) return false;
    const itemFiles = [
      ...(item.files ?? []),
      ...((item as OutOfScopeItem).fixPlan?.files ?? []),
    ];
    return fixedResults.some(
      (r) =>
        r.title === item.title &&
        (r.fileNames.length === 0 || itemFiles.length === 0 || r.fileNames.some((n) => itemFiles.includes(n))),
    );
  };
  // List-view sections with the settled (fixed) items removed, using
  // the same isFixedItem judgment as the deck. Skipped / failed items
  // are unresolved and stay listed. The stored diagnosis is untouched —
  // this is display filtering only.
  const listFixableItems = (diagnosis?.fixableItems ?? []).filter((item) => !isFixedItem(item));
  const listOutOfScopeItems = (diagnosis?.outOfScopeItems ?? []).filter((o) => !isFixedItem(o));
  const deckEntries: DeckEntry[] = [];
  if (diagnosis && diagnosis.diagnosedAt) {
    if (!diagnosis.consumed) {
      for (const item of diagnosis.fixableItems) {
        if (isFixedItem(item)) continue;
        deckEntries.push({ kind: "fixable", key: `fixable:${item.title}::${item.matter ?? item.title}`, title: item.title, item });
      }
    }
    for (const o of diagnosis.outOfScopeItems) {
      // Already-excluded items are settled records, not pending
      // judgments; 対処不要 items need no judgment either. An
      // out-of-scope item joins the deck only when a decision is
      // actually attached to it.
      if (deckExcludedItems.some((e) => e.matter === (o.matter ?? o.title))) continue;
      if (isFixedItem(o)) continue;
      if (!(isConsultable(o) || o.fixPlan || isRoomMemoryDisabled(o))) continue;
      deckEntries.push({ kind: "oos", key: `oos:${o.title}::${o.matter ?? o.title}`, title: o.title, item: o });
    }
  }
  const deckRemaining = deckEntries.filter((e) => !deckDecisions.some((d) => d.key === e.key));
  const deckCurrent = deckRemaining[0] ?? null;
  // deckTotal is derived from the (already fixed-filtered) entries, so
  // the progress denominator and the 判断待ち count follow the
  // exclusion automatically.
  const deckTotal = deckRemaining.length + deckDecisions.length;
  // The deck panel follows the view toggle alone, not the queue size:
  // even when the fixed exclusion (or anything else) empties the
  // queue, the toggle stays visible and the deck's empty state
  // （判断待ち 0 件 / 0 of 0 processed) stays reachable, so the user can
  // always check that nothing is pending; the progress bar already
  // guards a 0 denominator.
  const deckActive = diagView === "deck";
  const pushDeckDecision = (d: DeckDecision) => {
    setDeckDecisions((prev) => [...prev.filter((x) => x.key !== d.key), d]);
  };
  const removeDeckDecision = (key: string) => {
    setDeckDecisions((prev) => prev.filter((x) => x.key !== key));
  };
  // What 進める does for this entry: returns the branch so the card can
  // state the consequence first, before the user decides.
  const deckProceedKind = (entry: DeckEntry): "keep" | "promote" | "consult" | "enable" | "promoted" => {
    if (entry.kind === "fixable") return "keep";
    const o = entry.item as OutOfScopeItem;
    if (isRoomMemoryDisabled(o)) return "enable";
    if (o.promoted === true) return "promoted";
    if (o.fixPlan && diagnosis && !diagnosis.consumed) return "promote";
    if (isConsultable(o)) return "consult";
    return "keep";
  };
  // Body text of the deck card's 「進めると」 block, unified per item
  // kind. Display wording only; what 進める actually does is unchanged
  // (see deckProceed).
  const deckProceedBody = (entry: DeckEntry): string => {
    if (entry.kind === "fixable") return t.deckProceedFixable;
    switch (deckProceedKind(entry)) {
      case "promote": return t.deckProceedPromote;
      case "consult": return t.deckProceedConsult;
      case "enable": return t.deckProceedEnable;
      case "promoted": return t.deckProceedPromoted;
      default: return t.deckProceedKeep;
    }
  };
  const deckProceed = (entry: DeckEntry) => {
    const base = { key: entry.key, kind: entry.kind, title: entry.title, item: entry.item };
    if (entry.kind === "fixable") {
      pushDeckDecision({ ...base, matter: (entry.item as FixableItem).matter ?? entry.title, action: "proceed", actionLabel: t.deckLabelKeep });
      return;
    }
    const o = entry.item as OutOfScopeItem;
    const matter = o.matter ?? o.title;
    const kind = deckProceedKind(entry);
    if (kind === "enable") {
      void copyEnableInstruction(o, p?.checklist?.sideChatRooms ?? []);
      pushDeckDecision({ ...base, matter, action: "proceed", actionLabel: t.deckLabelEnable });
      return;
    }
    if (kind === "promote") {
      promoteToggle.mutate(o, {
        onSuccess: () => pushDeckDecision({ ...base, matter, action: "proceed", actionLabel: t.deckLabelPromote, promoted: true }),
      });
      return;
    }
    if (kind === "consult") {
      void consult(o);
      pushDeckDecision({ ...base, matter, action: "proceed", actionLabel: t.deckLabelConsult });
      return;
    }
    pushDeckDecision({ ...base, matter, action: "proceed", actionLabel: kind === "promoted" ? t.deckLabelPromoted : t.deckLabelAsIs });
  };
  const deckReject = (entry: DeckEntry) => {
    const base = { key: entry.key, kind: entry.kind, title: entry.title, item: entry.item };
    if (entry.kind === "fixable") {
      const item = entry.item as FixableItem;
      agreeNoFix.mutate(item, {
        onSuccess: () => pushDeckDecision({ ...base, matter: item.matter ?? item.title, action: "reject", actionLabel: t.deckLabelRejectFixable, source: "fixable" }),
      });
      return;
    }
    const o = entry.item as OutOfScopeItem;
    excludeOutOfScope.mutate(o, {
      onSuccess: () => pushDeckDecision({ ...base, matter: o.matter ?? o.title, action: "reject", actionLabel: t.deckLabelRejectOos, source: "outOfScope" }),
    });
  };
  const deckHold = (entry: DeckEntry) => {
    const item = entry.item as FixableItem | OutOfScopeItem;
    pushDeckDecision({ key: entry.key, kind: entry.kind, title: entry.title, matter: item.matter ?? entry.title, action: "hold", actionLabel: t.deckLabelHold, item: entry.item });
  };
  const deckUndo = (d: DeckDecision) => {
    if (d.action === "reject") {
      // The rejection was recorded through the existing exclusion
      // store; undoing it is the management view's 除外を解除.
      const rec = deckExcludedItems.find((e) => e.source === d.source && e.matter === d.matter);
      if (!rec) {
        setNotice(t.deckUndoMissingNotice);
        return;
      }
      restoreExcluded.mutate(rec, { onSuccess: () => removeDeckDecision(d.key) });
      return;
    }
    if (d.promoted) {
      promoteToggle.mutate(d.item as OutOfScopeItem, { onSuccess: () => removeDeckDecision(d.key) });
      return;
    }
    removeDeckDecision(d.key);
  };
  // Swipe on the current card (auxiliary to the three buttons):
  // horizontal drag past the threshold decides 進める (right) or
  // 却下 (left); vertical scrolling stays available via pan-y.
  const deckDragRef = useRef<number | null>(null);
  const [deckDragX, setDeckDragX] = useState(0);
  const onDeckPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (controlsDisabled) return;
    deckDragRef.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onDeckPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (deckDragRef.current == null) return;
    setDeckDragX(Math.max(-160, Math.min(160, e.clientX - deckDragRef.current)));
  };
  const onDeckPointerEnd = () => {
    if (deckDragRef.current == null) return;
    const x = deckDragX;
    deckDragRef.current = null;
    setDeckDragX(0);
    if (!deckCurrent || controlsDisabled) return;
    if (x > 90) deckProceed(deckCurrent);
    else if (x < -90) deckReject(deckCurrent);
  };
  const deckCardContent = (entry: DeckEntry) => {
    if (entry.kind === "fixable") {
      const item = entry.item as FixableItem;
      return (
        <>
          <div className="flex items-baseline justify-between gap-2">
            <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ color: "var(--accent)", border: "1px solid var(--accent)" }}>{t.chipFixable}</span>
            <span className="num shrink-0 text-xs text-[var(--dim)]">{fmtDelta(item.expectedBytesDelta, lang)}</span>
          </div>
          <p className="mt-2 text-base font-bold leading-6 text-[var(--text)]">{item.title}</p>
          <ProceedBox body={deckProceedBody(entry)} lang={lang} />
          <div className="mt-4 space-y-3">
            <DeckFilesRow files={item.files} lang={lang} />
            <DeckInfoRow label={t.labelCurrentState}><p>{item.matter ?? item.title}</p></DeckInfoRow>
            <DeckInfoRow label={t.labelChange}><p>{item.change}</p></DeckInfoRow>
            <DeckInfoRow label={t.labelImpact}><p>{item.risk}</p></DeckInfoRow>
            <DeckInfoRow label={t.labelRollback}><p>{itemRollback(item, lang)}</p></DeckInfoRow>
          </div>
        </>
      );
    }
    const o = entry.item as OutOfScopeItem;
    const outlook = effectiveOutlook(o);
    const chip = outlook ? outlookChipStyle(outlook) : null;
    return (
      <>
        <div className="flex items-start justify-between gap-2">
          <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ color: "var(--dim)", border: "1px solid var(--border)" }}>{t.chipOutOfScope}</span>
          <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
            {promotedChip(o)}
            {outlook && chip && (
              <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ color: chip.color, border: `1px solid ${chip.border}` }}>{t.outlookLabel[outlook]}</span>
            )}
          </div>
        </div>
        <p className="mt-2 text-base font-bold leading-6 text-[var(--text)]">{o.title}</p>
        <ProceedBox body={deckProceedBody(entry)} lang={lang} />
        <div className="mt-4 space-y-3">
          {(o.files && o.files.length > 0) && <DeckFilesRow files={o.files} lang={lang} />}
          {o.matter && <DeckInfoRow label={t.labelCurrentState}><p>{o.matter}</p></DeckInfoRow>}
          <DeckInfoRow label={t.labelReason}><p>{o.reason}</p></DeckInfoRow>
        </div>
        {fixPlanBlock(o)}
      </>
    );
  };

  const header = (
    <div className="pt-4 pb-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-[var(--dim)]">{t.lastMeasured}</p>
          <p className="num text-lg font-semibold text-[var(--text)]">{data?.measuredAt ? fmtDateTime(data.measuredAt, lang, tz) : t.notMeasured}</p>
        </div>
        <LangToggle lang={lang} onChange={(l) => setLanguage.mutate(l)} />
      </div>
      {notice && !busy && <p className="mt-1 text-xs text-[var(--dim)]">{notice}</p>}
    </div>
  );

  // 「今すぐ更新」ボタンは初診結果カードの外、カード直下に独立配置する。
  // ボタンの下は動的領域：待機中は注意書き、実行中はその場所が
  // 「計測・診断中」の状態パネルに切り替わる。状態パネルの表示場所は
  // ここだけに一本化する（以前ヘッダーに出していた表示は廃止）。
  const measureRow = (
    <div className="mt-3">
      <button type="button" aria-label={t.updateNow} disabled={controlsDisabled} onClick={() => measure.mutate()} className="flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--accent)] px-4 py-2.5 text-sm font-bold text-[var(--accent)] disabled:opacity-40">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0">
          <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
          <path d="M21 3v5h-5" />
          <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
          <path d="M8 16H3v5" />
        </svg>
        {t.updateNow}
      </button>
      {busy && busyType ? (
        <div className="mt-3 rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--surface)] px-4 py-3" role="status">
          <p className="flex items-center gap-2 text-sm font-bold text-[var(--accent)]">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0">
              <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
              <path d="M21 3v5h-5" />
              <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
              <path d="M8 16H3v5" />
            </svg>
            {busyType === "repair" ? t.busyRepairTitle : t.busyMeasureTitle}
          </p>
          <div className="mt-2 space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs text-[var(--dim)]">{t.busyStartedAt}</span>
              <span className="num text-sm font-bold text-[var(--text)]">{fmtTime(data?.busyStartedAt ?? null, lang, tz)}</span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs text-[var(--dim)]">{t.busyShowingLabel}</span>
              <span className="num text-sm font-bold text-[var(--text)]">{data?.measuredAt ? t.busyShowingAt(fmtDateTime(data.measuredAt, lang, tz)) : t.busyNoneYet}</span>
            </div>
          </div>
          <p className="mt-2 border-t border-[var(--border)] pt-2 text-xs leading-5 text-[var(--dim)]">
            {busyType === "repair" ? t.busyRepairNote : t.busyMeasureNote}
          </p>
          <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{t.busyLabel[busyType]}</p>
        </div>
      ) : (
        <p className="mt-2 text-xs leading-5 text-[var(--dim)]">{t.measureIdleNote}</p>
      )}
    </div>
  );

  const repairTargetCount = listFixableItems.length + listOutOfScopeItems.filter((o) => o.promoted === true).length;
  const repairHasTarget = repairTargetCount > 0 && !(diagnosis?.consumed ?? false);
  const repairRow = (
    <div>
      <button type="button" aria-label={t.repairRun} disabled={!repairEnabled} onClick={() => repair.mutate()} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-bold text-[#06251f] disabled:opacity-40">
        {busyType === "repair" ? t.repairRunning : repairHasTarget ? t.repairRunCount(fmt(repairTargetCount, lang)) : t.repairRun}
      </button>
      <p className="mt-2 text-xs leading-5 text-[var(--dim)]">
        {repairHasTarget ? t.repairNoteHas : t.repairNoteNone}
      </p>
    </div>
  );

  if (q.isPending) {
    return (<div className="min-h-screen bg-[var(--bg)]"><SafeAreaTopScrim backgroundColor="var(--bg)" /><main className="mx-auto max-w-3xl px-4">{header}<p className="py-16 text-center text-sm text-[var(--dim)]">{t.loading}</p></main></div>);
  }
  if (q.error || !data) {
    return (<div className="min-h-screen bg-[var(--bg)]"><SafeAreaTopScrim backgroundColor="var(--bg)" /><main className="mx-auto max-w-3xl px-4">{header}<div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-5 text-center"><p className="text-sm text-[var(--text)]">{t.loadFailed}</p><button type="button" aria-label={t.reload} onClick={() => void q.refetch()} className="mt-3 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-bold text-[#06251f]">{t.reload}</button></div></main></div>);
  }
  if (!data.hasData || !p) {
    return (<div className="min-h-screen bg-[var(--bg)]"><SafeAreaTopScrim backgroundColor="var(--bg)" /><main className="mx-auto max-w-3xl px-4">{header}{data.taskFailure && <TaskFailureBanner failure={data.taskFailure} lang={lang} />}<div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-6 text-center"><p className="text-base font-bold text-[var(--text)]">{t.noDataTitle}</p><p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--dim)]">{t.noDataBody}</p><button type="button" aria-label={t.firstMeasure} disabled={controlsDisabled} onClick={() => measure.mutate()} className="mt-4 rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-bold text-[#06251f] disabled:opacity-40">{busyType === "measurement" ? t.measuringNow : t.firstMeasure}</button>{notice && <p className="mt-3 text-xs text-[var(--dim)]">{notice}</p>}</div></main></div>);
  }

  const mem = p.systemFiles.find((f) => f.name === "MEMORY.md");
  const residentBytes = p.systemFiles.reduce((s, f) => s + f.bytes, 0);
  const memBytes = mem?.bytes ?? 0;
  const { signals } = buildSignals(p, lang);
  const alerts = buildAlerts(p, lang);
  const referenceInfo = buildReferenceInfo(p, lang, tz);
  // 初診カードの枠色: カスタマイズの進み具合では変えない。通常は落ち着いた
  // 枠色で、実際に注意（warn）／要対応（danger）の項目があるときだけ
  // アンバー／赤にする。
  const frameColor = alerts.some((a) => a.level === "danger")
    ? "var(--red)"
    : alerts.some((a) => a.level === "warn")
      ? "var(--amber)"
      : "var(--border)";
  // 初診上部の主要数値（KPI）用の集計。
  const diskUsed = p.disk ? diskUsedBytes(p.disk) : 0;
  const diskUsedPct = p.disk && p.disk.totalBytes > 0 ? (diskUsed / p.disk.totalBytes) * 100 : 0;
  const kpiChecklist = p.checklist ?? null;
  const kpiTemplateNames = kpiChecklist
    ? kpiChecklist.coreTemplateNames
    : CORE_FILES.filter((name) => {
        const f = p.systemFiles.find((x) => x.name === name);
        return f != null && f.bytes === CORE_TEMPLATE_BYTES[name];
      });
  const kpiCustomizedCore = CORE_FILES.length - CORE_FILES.filter((n) => kpiTemplateNames.includes(n)).length;
  const kpiRooms = kpiChecklist && kpiChecklist.sideChatMemoryStatus === "checked" ? (kpiChecklist.sideChatRooms ?? null) : null;
  const kpiMemoryCreated = kpiRooms ? kpiRooms.filter((r) => r.hasMemory).length : null;
  const sortedFiles = [...p.systemFiles].sort((a, b) => b.chars - a.chars);
  // Graph points come from the server (graphPoints): EVERY stored
  // measurement inside the last 30 days — no per-day representative
  // collapsing — plus the latest measurement, each with its embedded
  // repair's fixed count. Values are plotted in KiB; the tooltip also
  // shows the raw byte counts. The list below keeps using the full
  // history as well.
  const chartData = (data.graphPoints ?? []).map((g) => ({
    at: g.measuredAt,
    ts: new Date(g.measuredAt).getTime(),
    memoryKiB: Math.round((g.memoryBytes / 1024) * 100) / 100,
    residentKiB: Math.round((g.residentBytes / 1024) * 100) / 100,
    memoryBytes: g.memoryBytes,
    residentBytes: g.residentBytes,
    fixedCount: g.fixedCount,
  }));
  const historyNewest = [...data.history].reverse();
  const lastRepair = data.lastRepair;
  // 二次診断の件数表示：見出しと結果上部の件数カードは、実際に表示して
  // いる一覧（修正済みの項目を除いたもの）の件数と一致させる。
  const diagFixableCount = listFixableItems.length;
  const diagOutOfScopeCount = listOutOfScopeItems.length;
  const diagTotalCount = diagFixableCount + diagOutOfScopeCount;
  // 0件のときに未確認の対象を別途伝えるための注記。既存の計測データ
  // （チェックリストのステータスが "unknown" の対象）からだけ作り、
  // 該当が無ければ何も出さない。
  const diagUnconfirmedNotes: string[] = [];
  if (p?.checklist?.sideChatMemoryStatus === "unknown") {
    diagUnconfirmedNotes.push(t.unconfirmedSideChat);
  }
  if (p?.checklist?.sideChatOrphanStatus === "unknown" && (p?.checklist?.sideChatMemories ?? []).length > 0) {
    diagUnconfirmedNotes.push(t.unconfirmedOrphan);
  }
  const excludedItems = data.excludedItems ?? [];
  // 派生層の反映確認待ち（未解決の管理記録）。詳細・棚卸しの中だけに出し、
  // 初診には出さない。
  const pendingChecks = data.pendingChecks ?? [];
  const fixableExcluded = excludedItems.filter((e) => e.source === "fixable");
  const diagnosisExcluded = excludedItems.filter((e) => e.source === "outOfScope");
  // 詳細・棚卸し（サイドチャットのメモリ）の集計。棚卸しで計測済みの
  // sideChatMemories / sideChatRooms からだけ作り、確定できないときは
  // 「確認できませんでした」側に倒す（推測で埋めない）。
  const scChecklist = p.checklist ?? null;
  const scChecked = scChecklist != null && scChecklist.sideChatMemoryStatus === "checked";
  const scMemories = scChecked ? (scChecklist?.sideChatMemories ?? []) : [];
  const scRoomsAll = scChecked ? (scChecklist?.sideChatRooms ?? null) : null;
  const scCreatedCount = scRoomsAll ? scRoomsAll.filter((r) => r.hasMemory).length : scMemories.length;
  const scTotalRooms = scRoomsAll ? scRoomsAll.length : scMemories.length;
  const scTotalBytesCalc = scMemories.length > 0 ? scMemories.reduce((a, m) => a + m.bytes, 0) : (scChecked ? (scChecklist?.sideChatMemoryTotalBytes ?? 0) : 0);
  const scMaxBytesCalc = scMemories.length > 0 ? Math.max(...scMemories.map((m) => m.bytes)) : null;
  // ディスクの内訳の分類数（ダウンロード／添付／バックアップの3分類）。
  const diskCategoryCount = p.disk ? 3 : 0;
  // メモリファイルの参照・編集の一覧（最新の計測で列挙されたものだけ）。
  // After a save commits, the saved file's entry shows the result
  // record's post-save size (committedFileMeta) instead of the last
  // measurement's, so the list and the done panel agree; a newer
  // measurement clears the override (see the effect above).
  const memoryFilesList = deriveMemoryFiles(p).map((f) =>
    committedFileMeta && f.fileId === committedFileMeta.fileId
      ? {
          ...f,
          bytes: committedFileMeta.bytes,
          ...(committedFileMeta.chars != null ? { chars: committedFileMeta.chars } : {}),
          ...(committedFileMeta.updatedAt ? { updatedAt: committedFileMeta.updatedAt } : {}),
        }
      : f,
  );
  const memoryFileGroups: { category: MemoryFileEntryView["category"]; files: MemoryFileEntryView[] }[] = (
    ["canonical", "derived", "reference"] as const
  ).map((category) => ({ category, files: memoryFilesList.filter((f) => f.category === category) }));
  // チャットのログ（改修B）: メインを最上部に固定し、それ以外は項目件数
  // の降順。アーカイブ済みは既定で隠し、別の折りたたみ枠に分ける。
  const chatLog = p.chatLog ?? null;
  const chatLogActive = chatLog && chatLog.status === "ok" ? chatLog.chats.filter((c) => !c.archived) : [];
  const chatLogArchived = chatLog && chatLog.status === "ok" ? chatLog.chats.filter((c) => c.archived) : [];
  const chatLogMain = chatLogActive.find((c) => c.isMain) ?? null;
  const chatLogOthers = chatLogActive.filter((c) => c !== chatLogMain).sort((a, b) => b.itemCount - a.itemCount);
  const chatLogOrdered = chatLogMain ? [chatLogMain, ...chatLogOthers] : chatLogOthers;
  const chatLogMax = chatLogActive.length > 0 ? Math.max(...chatLogActive.map((c) => c.itemCount)) : 0;
  const chatLogArchivedMax = chatLogArchived.length > 0 ? Math.max(...chatLogArchived.map((c) => c.itemCount)) : 0;
  // 定期タスク: システム診断の自動更新は自スペースの定期実行。cron の
  // 振り分け（cronUser / cronSystem）の中から自スペースのジョブを探し、
  // 上部に独立して出す（中段の利用者タスク一覧とは重複させない）。
  const diagnosisCronJob = [...p.cronUser, ...p.cronSystem].find((c) => c.id === "sisutemuzhen-duan-daily-refresh" || c.id.includes("sisutemuzhen-duan")) ?? null;
  const cronUserVisible = p.cronUser.filter((c) => !diagnosisCronJob || c.id !== diagnosisCronJob.id);

  // One already-excluded record as a card, shared by both exclusion
  // sections: title, target files, then the state at exclusion time
  // (matter) and the reason (note, with its leading agreement date
  // dropped for display) as separate labeled blocks, the exclusion
  // timestamp on its own line, and the 除外を解除 button at the bottom
  // right. The button calls restoreExcludedItem exactly as before.
  const excludedCard = (e: ExcludedItemView) => {
    const displayNote = stripNoteDatePrefix(e.note);
    return (
      <div key={e.id} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
        <p className="text-sm font-bold text-[var(--text)]">{e.title}</p>
        <TargetFilesLine files={e.files} lang={lang} />
        <div className="mt-3 space-y-3 border-t border-[var(--border)] pt-3">
          <div>
            <p className="text-xs text-[var(--dim)]">{t.excludedStateLabel}</p>
            <p className="mt-1 text-sm leading-6 text-[var(--text)]">{e.matter}</p>
          </div>
          {displayNote && (
            <div>
              <p className="text-xs text-[var(--dim)]">{t.excludedReasonLabel}</p>
              <p className="mt-1 text-sm leading-6 text-[var(--text)]">{displayNote}</p>
            </div>
          )}
          {e.excludedAt && <p className="num text-xs text-[var(--dim)]">{t.excludedAtLine(fmtExcludedAt(e.excludedAt, lang, tz))}</p>}
        </div>
        <div className="mt-3 flex justify-end">
          <button type="button" aria-label={t.restoreAria(e.title)} disabled={controlsDisabled} onClick={() => restoreExcluded.mutate(e)} className="flex items-center gap-1.5 rounded-lg border border-[var(--accent)] px-3.5 py-2 text-sm font-bold text-[var(--accent)] disabled:opacity-40">
            <Undo2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t.restoreExcluded}
          </button>
        </div>
      </div>
    );
  };
  // Items of the displayed diagnosis that can still be excluded from
  // this view. Same membership rules as before: fixable items are
  // listed unless the diagnosis was consumed by a repair, and
  // out-of-scope items already in the exclusion record are omitted.
  const maintFixableItems = diagnosis && !diagnosis.consumed ? diagnosis.fixableItems : [];
  const maintOutOfScopeItems = diagnosis
    ? diagnosis.outOfScopeItems.filter((o) => !excludedItems.some((e) => e.matter === (o.matter ?? o.title)))
    : [];

  // One chat row of チャットのログ: name, a relative bar against the
  // largest item count in its group, and the three counts. The main
  // chat carries its fixed note. No percentage of any capacity is ever
  // shown — the counts are accumulated history volume, not how full
  // the current context is.
  const chatLogRow = (c: NonNullable<Payload["chatLog"]>["chats"][number], max: number) => (
    <div key={c.chatId} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
      <p className="text-sm font-bold text-[var(--text)]">{c.name}{c.isMain && <span className="ml-1 text-xs font-medium text-[var(--dim)]">{t.chatLogMainSuffix}</span>}</p>
      <div className="mt-2">
        <Bar pct={max > 0 ? (c.itemCount / max) * 100 : 0} minPct={0} />
      </div>
      <p className="num mt-2 text-xs leading-5 text-[var(--dim)]">{t.chatLogCounts(fmt(c.messageCount, lang), fmt(c.itemCount, lang), fmt(c.compactionCount, lang))}</p>
      {c.isMain && (
        <p className="mt-1.5 text-xs leading-5 text-[var(--dim)]">{t.chatLogMainNote}</p>
      )}
    </div>
  );

  if (view === "memoryFiles") {
    // The open file comes from the live list when it is there, and
    // from the snapshot taken at open time when it is not: a data
    // update (re-measurement, the fetch save's own invalidation, a
    // repair snapshot) must never unmount an open file's panel.
    const selectedFile =
      memoryFilesList.find((f) => f.fileId === selectedFileId) ??
      (selectedEntry && selectedEntry.fileId === selectedFileId ? selectedEntry : null);
    // The panel renders ONLY the held (committed) record: the fileId
    // guard is applied when the record is committed (a record that
    // does not belong to the open file is never shown as its body),
    // and a record that has just arrived is not shown until the
    // settle gate commits it, so the meta lines and the body appear
    // together in a single swap.
    const heldForFile = heldContent && heldContent.fileId === selectedFileId ? heldContent : null;
    const contentState = heldForFile ? heldForFile.state : (fileContentQ.data?.state ?? null);
    const contentRecord = heldForFile ? heldForFile.record : null;
    // A terminal result already exists in the live query but has not
    // been committed yet: the panel stays on the loading frame below
    // instead of flashing the new body in early.
    const contentSettling =
      !heldForFile &&
      ((fileContentQ.data?.state === "ready" && fileContentQ.data?.record?.fileId === selectedFileId) ||
        fileContentQ.data?.state === "failed");
    // Chunked body rendering: at most CONTENT_CHUNK_CHARS more
    // characters enter the DOM per 「続きを表示」 tap.
    const CONTENT_CHUNK_CHARS = 20000;
    const bodyContent = contentRecord?.content ?? "";
    const shownBody = editPhase === "view" ? bodyContent.slice(0, contentVisibleChars) : bodyContent;
    const bodyHiddenChars = Math.max(0, bodyContent.length - shownBody.length);
    // 直接編集の可否: 正本かつ、全文（部分表示でない）を正確に取得
    // できていて、改行コードの変換が起きないものだけ。派生・参照のみ
    // のファイルには編集コントロール自体を置かない。
    const isCanonicalFile = selectedFile?.category === "canonical";
    const fullTextReady =
      contentState === "ready" && contentRecord != null && !contentRecord.partial && contentRecord.sha256 != null;
    const draftHasCr = contentRecord?.content.includes("\r") ?? false;
    const canEditFile = isCanonicalFile && fullTextReady && !draftHasCr;
    const derivedFiles = memoryFilesList.filter((f) => f.category === "derived");
    const confirmDiff = editPhase === "confirm" && editBase ? computeLineDiff(editBase.content, draft) : null;
    const confirmAdded = confirmDiff?.filter((l) => l.type === "add").length ?? 0;
    const confirmDeleted = confirmDiff?.filter((l) => l.type === "del").length ?? 0;
    // The done panel renders ONLY the committed save result: the
    // live poll result is never shown directly, so the panel cannot
    // appear ahead of the records list and the file meta committed
    // in the same render.
    const editRecord = saveCommitted ? saveCommit.record : null;
    const editResultMissing = saveCommitted && saveCommit.missing;
    const draftFallback = (
      <div className="mt-3">
        <p className="text-xs leading-5 text-[var(--dim)]">{t.mfDraftNote}</p>
        <textarea readOnly aria-label={t.mfDraftAria} {...FIELDS.requestMemoryFileEdit.newContent} value={draft} rows={10} className="num mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs leading-5 text-[var(--text)]" />
        <button type="button" aria-label={t.mfCopyDraft} onClick={() => void copyDraft()} className="mt-2 rounded-md border border-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent)]">
          {draftCopied ? t.mfCopied : t.mfCopyDraft}
        </button>
      </div>
    );
    // Two-pane layout (2026-12-12): the file list is the left pane
    // and the selected file's view/edit panel is the right pane —
    // the panel lives ONLY here, no longer as a separate block above
    // the list. The view is a OneScreen so the panes below the header
    // each scroll independently instead of sharing the page scroll.
    // On narrow screens the list collapses into an overlay drawer
    // (mfListOpen) and the detail pane takes the full width.
    return (
      <div className="bg-[var(--bg)]">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <OneScreen maxWidth="76rem" className="px-4">
          <div className="pt-4 pb-3">
            <div className="flex items-start justify-between gap-3">
              <button type="button" aria-label={t.backToMain} onClick={() => setView("main")} className="flex items-center gap-1 text-sm text-[var(--dim)]">
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t.backToMain}
              </button>
              <LangToggle lang={lang} onChange={(l) => setLanguage.mutate(l)} />
            </div>
            <h1 className="mt-3 text-2xl font-bold text-[var(--text)]">{t.mfTitle}</h1>
            <div className="mt-3 lg:hidden">
              <button type="button" aria-label={mfListOpen ? t.mfListCloseAria : t.mfListOpenAria} aria-expanded={mfListOpen} onClick={() => setMfListOpen((v) => !v)} className="flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-bold text-[var(--text)]">
                <PanelLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t.mfListToggle}
              </button>
            </div>
          </div>

          <OneScreen.Fill>
            <div className="relative flex h-full min-h-0 gap-4 pb-4">
              {mfListOpen && (
                <div aria-hidden="true" onClick={() => setMfListOpen(false)} className="absolute inset-0 z-10 bg-black/60 lg:hidden" />
              )}
              <aside
                aria-label={t.mfListToggle}
                className={`flex-col overflow-y-auto pr-1 ${mfListOpen ? "absolute inset-y-0 left-0 z-20 flex w-[86%] max-w-xs border-r border-[var(--border)] bg-[var(--bg)] px-3 py-3 shadow-2xl lg:static lg:z-auto lg:w-80 lg:max-w-none lg:shrink-0 lg:border-r-0 lg:bg-transparent lg:px-0 lg:py-0 lg:shadow-none" : "hidden lg:flex lg:w-80 lg:shrink-0"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-[var(--text)]">{t.mfListToggle}</p>
                  <button type="button" aria-label={t.mfListCloseAria} onClick={() => setMfListOpen(false)} className="shrink-0 rounded-md border border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--dim)] lg:hidden">{t.close}</button>
                </div>
                {memoryFileGroups.map((group) => (
                  <section key={group.category} className="mt-5 first:mt-0">
                    <SectionTitle count={group.files.length} countSuffix={t.unitItems}>{t.categoryLabel[group.category]}</SectionTitle>
                    {group.files.length === 0 ? (
                      <p className="text-sm text-[var(--dim)]">{t.mfGroupNone}</p>
                    ) : (
                      <div className="space-y-2">
                        {group.files.map((f) => (
                          <button key={f.fileId} type="button" aria-label={t.mfOpenFileAria(f.path)} aria-current={f.fileId === selectedFileId ? "true" : undefined} disabled={controlsDisabled} onClick={() => openMemoryFile(f)} className={`block w-full rounded-[var(--radius)] border bg-[var(--surface)] px-4 py-3 text-left disabled:cursor-not-allowed disabled:opacity-40 ${f.fileId === selectedFileId ? "border-[var(--accent)]" : "border-[var(--border)]"}`}>
                            <span className="num block break-all text-sm font-bold text-[var(--text)]">{f.path}</span>
                            <span className="num mt-1 block text-xs text-[var(--dim)]">{t.mfFileMeta(fmt(f.bytes, lang), fmt(f.chars, lang), f.updatedAt ? t.mfFileUpdatedSuffix(fmtDateTime(f.updatedAt, lang, tz)) : "")}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                ))}
              </aside>

              <div ref={mfPaneRef} className="min-w-0 flex-1 overflow-y-auto pr-0.5">
          {/* Notices for this screen (fetch-start failures and
              refusals, save outcomes, draft-copy failures, the rebase
              note) render here, at the top of the detail pane, in the
              open file's context — there is no status line under the
              screen title. The in-flight fetch itself is shown only by
              the panel's own fetching frame below, which swaps to the
              body once, when the held record commits. */}
          {notice && <p className="mb-3 text-xs leading-5 text-[var(--dim)]">{notice}</p>}
          {!selectedFile && (
            <section className="rounded-[var(--radius)] border border-dashed border-[var(--border)] px-4 py-6">
              <p className="text-sm leading-6 text-[var(--dim)]">{t.mfSelectPrompt}</p>
            </section>
          )}
          {selectedFile && (
            <section className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="num break-all text-sm font-bold text-[var(--text)]">{selectedFile.path}</p>
                  <p className="mt-0.5 text-xs text-[var(--dim)]">{t.mfCategoryLine(t.categoryLabel[selectedFile.category])}</p>
                </div>
                {(editPhase === "view" || editPhase === "done") && (
                  <button type="button" aria-label={t.mfCloseFileAria} onClick={closeMemoryFile} className="shrink-0 rounded-md border border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--dim)]">{t.close}</button>
                )}
              </div>
              {!contentRecord &&
              (contentState === "pending" || contentSettling || fileContentQ.isLoading || requestFileContent.isPending) ? (
                <div className="mt-3 min-h-[50vh]">
                  <p className="text-sm text-[var(--dim)]">{t.mfFetching}</p>
                </div>
              ) : contentState === "ready" && contentRecord ? (
                <div className="mt-3">
                  <div className="num space-y-0.5 text-xs leading-5 text-[var(--dim)]">
                    <p>{t.mfSizeLine(contentRecord.fullBytes != null ? t.mfBytesValue(fmt(contentRecord.fullBytes, lang)) : t.mfSizeAtMeasure(fmt(selectedFile.bytes, lang)))}</p>
                    <p>{t.mfUpdatedLine(contentRecord.updatedAt ? fmtDateTime(contentRecord.updatedAt, lang, tz) : t.mfUnknown)}</p>
                    <p className="break-all">{t.mfShaLine(contentRecord.sha256 ?? t.mfShaFailed)}</p>
                    <p>{t.mfFetchedLine(fmtDateTime(contentRecord.fetchedAt, lang, tz))}</p>
                  </div>
                  {contentRecord.partial && (
                    <p className="mt-2 text-xs font-bold leading-5 text-[var(--amber)]">{t.mfPartial(contentRecord.partialKind === "tail" ? t.mfPartialTail : t.mfPartialHead)}</p>
                  )}
                  {contentRecord.note && <p className="mt-2 text-xs leading-5 text-[var(--dim)]">{contentRecord.note}</p>}
                  {editPhase === "view" && (
                    <>
                      <pre className="num mt-3 max-h-[60vh] overflow-auto whitespace-pre-wrap break-all rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5 text-xs leading-5 text-[var(--text)]">{shownBody}</pre>
                      {bodyHiddenChars > 0 && (
                        <div className="mt-2">
                          <p className="text-xs leading-5 text-[var(--dim)]">{t.mfBodyTruncatedNote(fmt(bodyHiddenChars, lang))}</p>
                          <button type="button" aria-label={t.mfShowMoreAria} onClick={() => setContentVisibleChars((v) => v + CONTENT_CHUNK_CHARS)} className="mt-1.5 rounded-md border border-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent)]">{t.mfShowMore}</button>
                        </div>
                      )}
                      {isCanonicalFile && contentRecord.partial && (
                        <p className="mt-2 text-xs leading-5 text-[var(--dim)]">{t.mfPartialNoEdit}</p>
                      )}
                      {isCanonicalFile && fullTextReady && draftHasCr && (
                        <p className="mt-2 text-xs leading-5 text-[var(--dim)]">{t.mfCrlfNote}</p>
                      )}
                      {canEditFile && (
                        <button
                          type="button"
                          aria-label={t.mfEditAria(selectedFile.path)}
                          disabled={controlsDisabled}
                          onClick={() => {
                            if (!contentRecord.sha256) return;
                            setEditBase({ content: contentRecord.content, sha256: contentRecord.sha256 });
                            setDraft(contentRecord.content);
                            setEditPhase("editing");
                          }}
                          className="mt-3 rounded-md border border-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent)] disabled:opacity-40"
                        >
                          {t.mfEdit}
                        </button>
                      )}
                    </>
                  )}
                  {editPhase === "editing" && editBase && (
                    <div className="mt-3">
                      <label htmlFor="memory-file-editor" className="text-xs font-bold text-[var(--text)]">{t.mfEditContentLabel}</label>
                      <textarea
                        id="memory-file-editor"
                        aria-label={t.mfEditContentAria}
                        {...FIELDS.requestMemoryFileEdit.newContent}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        rows={18}
                        className="num mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5 text-xs leading-5 text-[var(--text)]"
                      />
                      <p className="num mt-1.5 break-all text-[11px] leading-5 text-[var(--dim)]">{t.mfBaseSha(editBase.sha256)}</p>
                      {draft === editBase.content ? (
                        <p className="mt-1.5 text-xs text-[var(--dim)]">{t.mfNoChange}</p>
                      ) : (
                        <p className="mt-1.5 text-xs text-[var(--dim)]">{t.mfHasChange}</p>
                      )}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" aria-label={t.mfCancelEdit} onClick={resetEditState} className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--dim)]">{t.mfCancelEdit}</button>
                        <button type="button" aria-label={t.mfConfirmDiff} disabled={draft === editBase.content} onClick={() => { setSaveRequestError(null); setPcError(null); setEditPhase("confirm"); }} className="rounded-md border border-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent)] disabled:opacity-40">{t.mfConfirmDiff}</button>
                      </div>
                    </div>
                  )}
                  {editPhase === "confirm" && editBase && (
                    <div className="mt-3">
                      <p className="text-sm font-bold text-[var(--text)]">{t.mfDiffTitle}</p>
                      <p className="num mt-1 text-xs text-[var(--dim)]">{t.mfDiffCounts(fmt(confirmAdded, lang), fmt(confirmDeleted, lang))}</p>
                      <div className="mt-2">
                        {confirmDiff ? (
                          <DiffView diff={confirmDiff} lang={lang} />
                        ) : (
                          <p className="text-xs leading-5 text-[var(--dim)]">{t.mfDiffTooBig(fmt(editBase.content.split("\n").length, lang), fmt(draft.split("\n").length, lang))}</p>
                        )}
                      </div>
                      <p className="mt-2 text-xs leading-5 text-[var(--dim)]">{t.mfSaveExplain}</p>
                      {saveRequestError && <p className="mt-2 text-xs font-bold leading-5 text-[var(--amber)]">{saveRequestError}</p>}
                      <label className="mt-3 flex items-start gap-2 text-sm leading-6 text-[var(--text)]">
                        <input type="checkbox" checked={registerPc} onChange={(e) => setRegisterPc(e.target.checked)} aria-label={t.mfPcLabel} className="mt-1.5 h-4 w-4 shrink-0" />
                        <span>{t.mfPcLabel}<span className="block text-xs leading-5 text-[var(--dim)]">{t.mfPcDesc}</span></span>
                      </label>
                      {registerPc && (
                        <div className="mt-2 space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5">
                          <div>
                            <label htmlFor="pc-kind" className="text-xs font-bold text-[var(--text)]">{t.mfPcKindLabel}</label>
                            <select id="pc-kind" aria-label={t.mfPcKindAria} value={pcKind} onChange={(e) => setPcKind(e.target.value as typeof pcKind)} className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm text-[var(--text)]">
                              <option value="correction">{t.pendingKindLabel.correction}</option>
                              <option value="transition">{t.pendingKindLabel.transition}</option>
                              <option value="invalidation">{t.pendingKindLabel.invalidation}</option>
                              <option value="retirement">{t.pendingKindLabel.retirement}</option>
                            </select>
                          </div>
                          <div>
                            <label htmlFor="pc-target" className="text-xs font-bold text-[var(--text)]">{t.mfPcTargetLabel}</label>
                            <select id="pc-target" aria-label={t.mfPcTargetAria} value={pcTarget} onChange={(e) => setPcTarget(e.target.value)} className="num mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm text-[var(--text)]">
                              <option value="">{t.mfPcSelectPlaceholder}</option>
                              {derivedFiles.map((f) => (
                                <option key={f.fileId} value={f.fileId}>{f.path}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label htmlFor="pc-old" className="text-xs font-bold text-[var(--text)]">{t.mfPcOldLabel}</label>
                            <input id="pc-old" aria-label={t.mfPcOldAria} {...FIELDS.requestMemoryFileEdit.pendingCheck.oldText} value={pcOld} onChange={(e) => setPcOld(e.target.value)} className="num mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm text-[var(--text)]" />
                          </div>
                          <div>
                            <label htmlFor="pc-new" className="text-xs font-bold text-[var(--text)]">{t.mfPcNewLabel}</label>
                            <input id="pc-new" aria-label={t.mfPcNewAria} {...FIELDS.requestMemoryFileEdit.pendingCheck.newText} value={pcNew} onChange={(e) => setPcNew(e.target.value)} className="num mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm text-[var(--text)]" />
                          </div>
                          {pcError && <p className="text-xs font-bold leading-5 text-[var(--amber)]">{pcError}</p>}
                        </div>
                      )}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" aria-label={t.mfBackEdit} disabled={requestEdit.isPending} onClick={() => setEditPhase("editing")} className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--dim)] disabled:opacity-40">{t.mfBackEdit}</button>
                        <button type="button" aria-label={t.mfSave} disabled={requestEdit.isPending || draft === editBase.content} onClick={() => void startSave()} className="rounded-md border border-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent)] disabled:opacity-40">{t.mfSave}</button>
                      </div>
                    </div>
                  )}
                  {editPhase === "saving" && (
                    <div className="mt-3">
                      <p className="text-sm text-[var(--dim)]">{t.mfSaving}</p>
                    </div>
                  )}
                  {editPhase === "done" && (
                    <div className="mt-3">
                      {editResultMissing || !editRecord ? (
                        <div>
                          <p className="text-sm font-bold leading-6 text-[var(--amber)]">{t.mfResultUnknownTitle}</p>
                          <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{t.mfResultUnknownBody}</p>
                          {draftFallback}
                          <button type="button" aria-label={t.mfRefetch} disabled={controlsDisabled} onClick={() => openMemoryFile(selectedFile)} className="mt-3 rounded-md border border-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent)] disabled:opacity-40">{t.mfRefetch}</button>
                        </div>
                      ) : editRecord.status === "saved" ? (
                        <div>
                          <p className="text-sm font-bold leading-6 text-[var(--accent)]">{t.mfSavedTitle}</p>
                          <div className="num mt-1 space-y-0.5 text-xs leading-5 text-[var(--dim)]">
                            <p>{t.mfSizeChange(editRecord.beforeBytes != null ? fmt(editRecord.beforeBytes, lang) : t.mfUnknown, editRecord.afterBytes != null ? fmt(editRecord.afterBytes, lang) : t.mfUnknown)}</p>
                            <p className="break-all">{t.mfAfterSha(editRecord.afterSha256 ?? t.mfUnknown)}</p>
                            {editRecord.backupPath && <p className="break-all">{t.mfBackupRestore(editRecord.backupPath)}</p>}
                          </div>
                          {editRecord.note && <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{editRecord.note}</p>}
                          {editRecord.pendingCheck && (
                            editRecord.pendingCheck.registered ? (
                              <p className="mt-2 text-xs font-bold leading-5 text-[var(--accent)]">{t.mfPcRegistered(!editRecord.pendingCheck.created)}</p>
                            ) : (
                              <p className="mt-2 text-xs font-bold leading-5 text-[var(--amber)]">{t.mfPcRegisterFailed(editRecord.pendingCheck.note ?? "")}</p>
                            )
                          )}
                          <p className="mt-2 text-xs leading-5 text-[var(--dim)]">{t.mfDiagRefreshNote}</p>
                          <button type="button" aria-label={t.mfShowBodyAria} onClick={resetEditState} className="mt-3 rounded-md border border-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent)]">{t.mfShowBody}</button>
                        </div>
                      ) : editRecord.status === "conflict" ? (
                        <div>
                          <p className="text-sm font-bold leading-6 text-[var(--amber)]">{t.mfConflictTitle}</p>
                          <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{t.mfConflictBody}</p>
                          <div className="num mt-1 space-y-0.5 text-xs leading-5 text-[var(--dim)]">
                            <p className="break-all">{t.mfOpenedSha(editBase?.sha256 ?? t.mfUnknown)}</p>
                            <p className="break-all">{t.mfCurrentSha(editRecord.beforeSha256 ?? t.mfUnknown)}</p>
                            {editRecord.backupPath && <p className="break-all">{t.mfBackupPlain(editRecord.backupPath)}</p>}
                          </div>
                          {editRecord.note && <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{editRecord.note}</p>}
                          {draftFallback}
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button
                              type="button"
                              aria-label={t.mfRefetchLatest}
                              disabled={controlsDisabled || requestFileContent.isPending}
                              onClick={() => {
                                rebaseRequestedRef.current = true;
                                requestFileContent.mutate(selectedFile.fileId);
                              }}
                              className="rounded-md border border-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent)] disabled:opacity-40"
                            >
                              {t.mfRefetchLatest}
                            </button>
                            <button type="button" aria-label={t.mfBackToEdit} onClick={() => setEditPhase("editing")} className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--dim)]">{t.mfBackToEdit}</button>
                          </div>
                        </div>
                      ) : (
                        <div>
                          <p className="text-sm font-bold leading-6 text-[var(--red)]">{editRecord.status === "unverified" ? t.mfUnverifiedTitle : t.mfFailedTitle}</p>
                          {editRecord.note && <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{editRecord.note}</p>}
                          {editRecord.backupPath && <p className="num mt-1 break-all text-xs leading-5 text-[var(--dim)]">{t.mfBackupRestore(editRecord.backupPath)}</p>}
                          {draftFallback}
                          <button type="button" aria-label={t.mfBackToEdit} onClick={() => setEditPhase("editing")} className="mt-3 rounded-md border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--dim)]">{t.mfBackToEdit}</button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : contentState === "failed" ? (
                <div className="mt-3">
                  <p className="text-sm leading-6 text-[var(--text)]">{t.mfFetchFailedTitle}</p>
                  {contentRecord?.note && <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{contentRecord.note}</p>}
                  <button type="button" aria-label={t.mfRefetchFileAria(selectedFile.path)} disabled={controlsDisabled} onClick={() => openMemoryFile(selectedFile)} className="mt-2 rounded-md border border-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent)] disabled:opacity-40">{t.mfRefetchBtn}</button>
                </div>
              ) : (
                <div className="mt-3">
                  <p className="text-sm text-[var(--dim)]">{t.mfNotFetched}</p>
                  <button type="button" aria-label={t.mfFetchFileAria(selectedFile.path)} disabled={controlsDisabled} onClick={() => openMemoryFile(selectedFile)} className="mt-2 rounded-md border border-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent)] disabled:opacity-40">{t.mfFetchBtn}</button>
                </div>
              )}
            </section>
          )}

          <section className="mt-8">
            <SectionTitle count={displayedEditRecords.length} countSuffix={t.unitItems}>{t.mfRecordsTitle}</SectionTitle>
            <details className="group mb-2">
              <summary className="flex cursor-pointer list-none items-center gap-1 text-sm text-[var(--dim)] [&::-webkit-details-marker]:hidden" aria-label={t.mfRecordsAboutAria}><ChevronRight className="h-4 w-4 shrink-0 transition-transform duration-200 group-open:rotate-90" aria-hidden="true" />{t.mfRecordsAboutSummary}</summary>
              <p className="mt-1.5 pl-5 text-xs leading-5 text-[var(--dim)]">{t.mfRecordsIntro}</p>
            </details>
            {displayedEditRecords.length === 0 ? (
              <p className="text-sm text-[var(--dim)]">{t.mfRecordsNone}</p>
            ) : (
              <div className="space-y-2">
                {displayedEditRecords.slice(0, 10).map((r) => (
                  <div key={r.editId} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span className={`text-sm font-bold ${r.status === "saved" ? "text-[var(--accent)]" : r.status === "conflict" ? "text-[var(--amber)]" : "text-[var(--red)]"}`}>{t.editStatusLabel[r.status]}</span>
                      <span className="num text-xs text-[var(--dim)]">{fmtDateTime(r.savedAt, lang, tz)}</span>
                    </div>
                    <p className="num mt-1 break-all text-xs leading-5 text-[var(--text)]">{r.path}</p>
                    <div className="num mt-0.5 space-y-0.5 text-[11px] leading-5 text-[var(--dim)]">
                      <p>{t.mfRecordSize(r.beforeBytes != null ? fmt(r.beforeBytes, lang) : t.mfUnknown, r.afterBytes != null ? fmt(r.afterBytes, lang) : t.mfUnknown)}</p>
                      {r.backupPath && <p className="break-all">{t.mfBackupPlain(r.backupPath)}</p>}
                    </div>
                    {r.note && <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{r.note}</p>}
                    {r.pendingCheck && (
                      <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{t.mfRecordPc(r.pendingCheck.registered, r.pendingCheck.note)}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
              </div>
            </div>
          </OneScreen.Fill>
        </OneScreen>
      </div>
    );
  }

  if (view === "maintenance") {
    return (
      <div className="min-h-screen bg-[var(--bg)]">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <main className="mx-auto max-w-3xl px-4 pb-10">
          <div className="pt-4 pb-3">
            <div className="flex items-start justify-between gap-3">
              <button type="button" aria-label={t.backToMain} onClick={() => setView("main")} className="flex items-center gap-1 text-sm text-[var(--dim)]">
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t.backToMain}
              </button>
              <LangToggle lang={lang} onChange={(l) => setLanguage.mutate(l)} />
            </div>
            <h1 className="mt-3 text-2xl font-bold text-[var(--text)]">{t.maintTitle}</h1>
            <p className="mt-2 text-sm leading-6 text-[var(--dim)]">{t.maintIntro}</p>
            {notice && <p className="mt-2 text-xs text-[var(--dim)]">{notice}</p>}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
              <p className="text-xs text-[var(--dim)]">{t.maintCountFixable}</p>
              <p className="num mt-0.5 text-xl font-bold text-[var(--text)]">{fmt(fixableExcluded.length, lang)} <span className="text-xs font-medium text-[var(--dim)]">{fixableExcluded.length === 1 ? t.unitItemSingular : t.unitItems}</span></p>
            </div>
            <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
              <p className="text-xs text-[var(--dim)]">{t.maintCountDiagnosis}</p>
              <p className="num mt-0.5 text-xl font-bold text-[var(--text)]">{fmt(diagnosisExcluded.length, lang)} <span className="text-xs font-medium text-[var(--dim)]">{diagnosisExcluded.length === 1 ? t.unitItemSingular : t.unitItems}</span></p>
            </div>
          </div>
          <p className="mt-3 flex items-start gap-1.5 text-sm leading-6 text-[var(--dim)]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
            {t.maintShield}
          </p>

          <section className="mt-6">
            <SectionTitle count={fixableExcluded.length} countSuffix={t.unitItems}>{t.maintCountFixable}</SectionTitle>
            <p className="mb-2 text-xs leading-5 text-[var(--dim)]">{t.maintFixableIntro}</p>
            {fixableExcluded.length === 0 ? (
              <p className="text-sm text-[var(--dim)]">{t.noneItems}</p>
            ) : (
              <div className="space-y-2">
                {fixableExcluded.map((e) => excludedCard(e))}
              </div>
            )}
          </section>

          <section className="mt-6">
            <SectionTitle count={diagnosisExcluded.length} countSuffix={t.unitItems}>{t.maintCountDiagnosis}</SectionTitle>
            <p className="mb-2 text-xs leading-5 text-[var(--dim)]">{t.maintDiagnosisIntro}</p>
            {diagnosisExcluded.length === 0 ? (
              <p className="text-sm text-[var(--dim)]">{t.noneItems}</p>
            ) : (
              <div className="space-y-2">
                {diagnosisExcluded.map((e) => excludedCard(e))}
              </div>
            )}
          </section>

          <section className="mt-6">
            <SectionTitle>{t.maintExcludableTitle}</SectionTitle>
            <p className="mb-3 text-sm leading-6 text-[var(--dim)]">{t.maintExcludableIntro}</p>
            <div className="space-y-5">
              <div>
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <p className="text-sm font-bold text-[var(--text)]">{t.maintFixableCanTitle}</p>
                  <span className="num shrink-0 text-sm text-[var(--dim)]">{fmt(maintFixableItems.length, lang)}{t.unitItems}</span>
                </div>
                {diagnosis?.consumed ? (
                  <p className="text-sm leading-6 text-[var(--dim)]">{t.maintConsumedNote}</p>
                ) : maintFixableItems.length === 0 ? (
                  <p className="text-sm text-[var(--dim)]">{t.noneItems}</p>
                ) : (
                  <div className="space-y-2">
                    {maintFixableItems.map((item, i) => (
                      <div key={`${item.title}-${i}`} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-sm font-bold text-[var(--text)]">{item.title}</span>
                          <span className="num shrink-0 text-xs text-[var(--dim)]">{fmtDelta(item.expectedBytesDelta, lang)}</span>
                        </div>
                        <TargetFilesLine files={item.files} plain lang={lang} />
                        <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{item.matter ?? item.title}</p>
                        <details className="group mt-2">
                          <summary className="flex cursor-pointer list-none items-center gap-1 text-xs text-[var(--dim)] [&::-webkit-details-marker]:hidden" aria-label={t.detailsTitleAria(item.title)}><ChevronRight className="h-4 w-4 shrink-0 transition-transform duration-200 group-open:rotate-90" aria-hidden="true" />{t.detailsLabel}</summary>
                          <div className="mt-1.5 space-y-1 pl-5">
                            <p className="text-xs leading-5 text-[var(--text)]">{t.changeLine(item.change)}</p>
                            <p className="text-xs leading-5 text-[var(--dim)]">{t.impactLine(item.risk)}</p>
                            <p className="text-xs leading-5 text-[var(--dim)]">{t.rollbackLine(itemRollback(item, lang))}</p>
                          </div>
                        </details>
                        <div className="mt-2 flex gap-2">
                          <button type="button" aria-label={t.excludeFromRepairAria(item.title)} disabled={controlsDisabled} onClick={() => agreeNoFix.mutate(item)} className="flex-1 rounded-md border border-[var(--border)] px-3 py-1.5 text-xs font-bold text-[var(--dim)] disabled:opacity-40">{t.excludeFromRepair}</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <p className="text-sm font-bold text-[var(--text)]">{t.maintDiagnosisCanTitle}</p>
                  <span className="num shrink-0 text-sm text-[var(--dim)]">{fmt(maintOutOfScopeItems.length, lang)}{t.unitItems}</span>
                </div>
                {maintOutOfScopeItems.length === 0 ? (
                  <p className="text-sm text-[var(--dim)]">{t.noneItems}</p>
                ) : (
                  <div className="space-y-2">
                    {maintOutOfScopeItems.map((item, i) => {
                      const outlook = effectiveOutlook(item);
                      const chip = outlook ? outlookChipStyle(outlook) : null;
                      return (
                        <div key={`${item.title}-${i}`} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-bold text-[var(--text)]">{item.title}</p>
                            <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
                              {promotedChip(item)}
                              {outlook && chip && (
                                <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ color: chip.color, border: `1px solid ${chip.border}` }}>{t.outlookLabel[outlook]}</span>
                              )}
                            </div>
                          </div>
                          {(item.files && item.files.length > 0) && <TargetFilesLine files={item.files} plain lang={lang} />}
                          {item.matter && <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{item.matter}</p>}
                          {(item.reason || item.fixPlan) && (
                            <details className="group mt-2">
                              <summary className="flex cursor-pointer list-none items-center gap-1 text-xs text-[var(--dim)] [&::-webkit-details-marker]:hidden" aria-label={t.detailsTitleAria(item.title)}><ChevronRight className="h-4 w-4 shrink-0 transition-transform duration-200 group-open:rotate-90" aria-hidden="true" />{t.detailsLabel}</summary>
                              <div className="mt-1.5 pl-5">
                                {fixPlanBlock(item)}
                                {item.reason && <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{t.reasonLine(item.reason)}</p>}
                              </div>
                            </details>
                          )}
                          <div className="mt-2 flex gap-2 [&>*]:min-w-0 [&>*]:flex-1">
                            {isConsultable(item) && (
                              <button type="button" aria-label={t.consultCopyAria(item.title)} onClick={() => void consult(item)} className="rounded-md border border-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent)]">{t.consultCopy}</button>
                            )}
                            {isRoomMemoryDisabled(item) && (
                              <button type="button" aria-label={t.enableCopyAria(roomMemoryChatName(item, p.checklist?.sideChatRooms ?? [], lang))} onClick={() => void copyEnableInstruction(item, p.checklist?.sideChatRooms ?? [])} className="rounded-md border border-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent)]">{t.enableCopy}</button>
                            )}
                            {promoteButton(item)}
                            <button type="button" aria-label={t.excludeTitleAria(item.title)} disabled={controlsDisabled} onClick={() => excludeOutOfScope.mutate(item)} className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs font-bold text-[var(--dim)] disabled:opacity-40">{t.excludeFromDiagnosis}</button>
                          </div>
                          {consultFeedback(item)}
                          {enableFeedback(item)}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto max-w-3xl px-4 pb-10">
        {header}
        {saveInFlight && (
          <div className="mb-3 rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--surface)] px-4 py-3" role="status">
            <p className="text-sm font-bold text-[var(--accent)]">{t.mfSavingMainTitle}</p>
            {selectedEntry && <p className="num mt-1 break-all text-xs text-[var(--text)]">{selectedEntry.path}</p>}
            <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{t.mfSavingMainNote}</p>
          </div>
        )}
        <div className="rounded-[var(--radius)] border bg-[var(--surface)] px-4 py-3" style={{ borderColor: frameColor }}>
          <div className="flex items-center justify-between gap-3">
            <p className="text-base font-bold text-[var(--text)]">{t.kpiTitle}</p>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <p className="text-xs text-[var(--dim)]">{t.kpiResident}</p>
              <p className="num mt-1 text-2xl font-bold text-[var(--text)]">{fmtBytes(residentBytes)}</p>
              <p className="num mt-0.5 text-xs text-[var(--dim)]">{t.kpiFiles(fmt(p.systemFiles.length, lang))}</p>
            </div>
            <div>
              <p className="text-xs text-[var(--dim)]">MEMORY.md</p>
              <p className="num mt-1 text-2xl font-bold text-[var(--text)]">{fmtBytes(memBytes)}</p>
              <p className="num mt-0.5 text-xs text-[var(--dim)]">{t.kpiMemoryItems(fmt(p.memoryEntryTotal, lang), fmt(mem?.lines ?? 0, lang))}</p>
            </div>
          </div>
          <div className="mt-3 border-t border-[var(--border)] pt-3">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-sm font-medium text-[var(--text)]">{t.kpiDisk}</p>
              {p.disk && <span className="num shrink-0 text-sm font-bold text-[var(--accent)]">{diskUsedPct.toFixed(1)}%</span>}
            </div>
            {p.disk ? (
              <>
                <p className="num mt-1 text-xl font-bold text-[var(--text)]">{fmtBytes(diskUsed)} <span className="text-sm font-medium text-[var(--dim)]">/ {fmtBytes(p.disk.totalBytes)}</span></p>
                <div className="mt-2"><Bar pct={diskUsedPct} color={diskUsedPct >= 90 ? "var(--red)" : diskUsedPct >= 80 ? "var(--amber)" : "var(--accent)"} /></div>
                <p className="num mt-1.5 text-xs text-[var(--dim)]">{t.kpiAvailable(fmtBytes(p.disk.availableBytes))}</p>
              </>
            ) : (
              <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{t.diskNextTime}</p>
            )}
          </div>
          <div className="mt-3 space-y-1.5 border-t border-[var(--border)] pt-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm text-[var(--text)]">{t.kpiRoomsLabel}</span>
              <span className="num text-sm font-bold text-[var(--text)]">{kpiRooms && kpiMemoryCreated != null ? t.kpiRoomsValue(fmt(kpiMemoryCreated, lang), fmt(kpiRooms.length, lang)) : t.kpiUnknown}</span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm text-[var(--text)]">{t.kpiCoreLabel}</span>
              <span className="num text-sm font-bold text-[var(--text)]">{t.kpiCoreValue(fmt(kpiCustomizedCore, lang), fmt(CORE_FILES.length, lang))}</span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm text-[var(--text)]">{t.kpiSkillsLabel}</span>
              <span className="num text-sm font-bold text-[var(--text)]">{t.kpiSkillsValue(fmt(p.customSkills.length, lang))}</span>
            </div>
          </div>
        </div>

        {measureRow}

        {alerts.length > 0 && (
          <section className="mt-6">
            <SectionTitle count={alerts.length}>{t.alertsTitle}</SectionTitle>
            <div className="space-y-2">
              {alerts.map((a, i) => (
                <div key={`${a.title}-${i}`} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                  <p className="text-sm font-bold text-[var(--text)]"><span className="mr-2 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ color: a.level === "danger" ? "var(--red)" : a.level === "warn" ? "var(--amber)" : "var(--dim)", border: `1px solid ${a.level === "danger" ? "var(--red)" : a.level === "warn" ? "var(--amber)" : "var(--border)"}` }}>{a.level === "danger" ? t.levelDanger : a.level === "warn" ? t.levelWarn : t.levelInfo}</span>{a.title}</p>
                  <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{a.detail}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="mt-6">
          <SectionTitle count={diagnosis && diagnosis.diagnosedAt ? diagTotalCount : undefined} countSuffix={t.unitItems} countDim>{t.diagTitle}</SectionTitle>
          {data.taskFailure && <TaskFailureBanner failure={data.taskFailure} lang={lang} />}
          {!diagnosis || !diagnosis.diagnosedAt ? (
            <p className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 text-sm leading-6 text-[var(--dim)]">{t.diagNone}</p>
          ) : (
            <div className="space-y-3">
              {diagTotalCount > 0 && (
                <div className="space-y-3">
                  <div>
                    <p className="flex items-start gap-1.5 text-sm font-bold leading-6 text-[var(--accent)]"><ShieldCheck className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />{t.diagShield}</p>
                    <p className="mt-0.5 pl-[22px] text-xs leading-5 text-[var(--dim)]">{t.diagShieldSub}</p>
                  </div>
                  <details className="group">
                    <summary className="flex cursor-pointer list-none items-center gap-1 text-sm text-[var(--dim)] [&::-webkit-details-marker]:hidden" aria-label={t.diagAboutAria}><ChevronRight className="h-4 w-4 shrink-0 transition-transform duration-200 group-open:rotate-90" aria-hidden="true" />{t.diagAboutSummary}</summary>
                    <div className="mt-1.5 space-y-2 pl-5 text-xs leading-5 text-[var(--dim)]">
                      <p>{t.diagIntro}</p>
                      <p>{t.diagAbout1}</p>
                      <p>{t.diagAbout2}</p>
                      <p>{t.diagAbout3}</p>
                    </div>
                  </details>
                  <div className="h-px bg-[var(--border)]" aria-hidden="true" />
                </div>
              )}
              {diagnosis.consumed && (
                <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                  <p className="text-sm font-bold text-[var(--text)]">{t.diagConsumed}</p>
                </div>
              )}
              {lastRepair && lastRepair.fixResults.length > 0 && (
                <div className="rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--surface)] p-4">
                  <p className="text-sm font-bold text-[var(--text)]">{t.repairResultTitle}</p>
                  <p className="num mt-1 text-xs text-[var(--dim)]">{t.repairRanAt(fmtDateTime(lastRepair.repairedAt, lang, tz))}</p>
                  <div className="mt-3 space-y-2">
                    {lastRepair.fixResults.map((r, i) => (
                      <div key={`${r.title}-${i}`} className="rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-sm font-medium text-[var(--text)]">{r.title}</span>
                          <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ color: r.status === "fixed" ? "var(--accent)" : r.status === "failed" ? "var(--red)" : "var(--dim)", border: `1px solid ${r.status === "fixed" ? "var(--accent)" : r.status === "failed" ? "var(--red)" : "var(--border)"}` }}>{r.status === "fixed" ? t.statusFixed : r.status === "failed" ? t.statusFailed : t.statusSkipped}</span>
                        </div>
                        {r.files.length > 0 && (
                          <div className="mt-1.5 space-y-0.5">
                            {r.files.map((f) => (
                              <p key={f.name} className="num text-xs text-[var(--dim)]">{t.repairFileLine(f.name, fmt(f.beforeBytes, lang), fmt(f.afterBytes, lang), fmtDelta(f.afterBytes - f.beforeBytes, lang))}</p>
                            ))}
                          </div>
                        )}
                        {r.note && <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{r.note}</p>}
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 space-y-1 text-xs leading-5 text-[var(--dim)]">
                    <p>{t.backupLabel}{lang === "en" ? ": " : "："}<span className="num break-all text-[var(--text)]">{lastRepair.backupLocation ?? t.noRecord}</span></p>
                    {lastRepair.rollback && <p>{t.repairRollbackLine(lastRepair.rollback)}</p>}
                  </div>
                </div>
              )}
              {diagTotalCount > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                    <p className="text-xs text-[var(--dim)]">{t.countFixable}</p>
                    <p className="num mt-0.5 text-xl font-bold text-[var(--text)]">{fmt(diagFixableCount, lang)} <span className="text-xs font-medium text-[var(--dim)]">{diagFixableCount === 1 ? t.unitItemSingular : t.unitItems}</span></p>
                  </div>
                  <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                    <p className="text-xs text-[var(--dim)]">{t.countOutOfScope}</p>
                    <p className="num mt-0.5 text-xl font-bold text-[var(--text)]">{fmt(diagOutOfScopeCount, lang)} <span className="text-xs font-medium text-[var(--dim)]">{diagOutOfScopeCount === 1 ? t.unitItemSingular : t.unitItems}</span></p>
                  </div>
                </div>
              )}
              {diagTotalCount === 0 && !diagnosis.consumed && (
                <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <p className="flex items-center gap-2 text-sm font-bold text-[var(--text)]"><CircleCheck className="h-5 w-5 shrink-0 text-[var(--accent)]" aria-hidden="true" />{t.diagZeroTitle}</p>
                  <p className="mt-1.5 text-sm leading-6 text-[var(--dim)]">{t.diagZeroBody}</p>
                  {diagUnconfirmedNotes.length > 0 && (
                    <div className="mt-2 space-y-1 border-t border-[var(--border)] pt-2">
                      {diagUnconfirmedNotes.map((n) => (
                        <p key={n} className="text-xs leading-5 text-[var(--amber)]">{n}</p>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex overflow-hidden rounded-lg border border-[var(--border)]" role="group" aria-label={t.viewGroupAria}>
                  <button type="button" aria-label={t.viewListAria} aria-pressed={!deckActive} onClick={() => setDiagView("list")} className={`px-3 py-1.5 text-xs font-bold ${!deckActive ? "bg-[var(--accent)] text-[#06251f]" : "text-[var(--dim)]"}`}>{t.viewList}</button>
                  <button type="button" aria-label={t.viewDeckAria} aria-pressed={deckActive} onClick={() => setDiagView("deck")} className={`px-3 py-1.5 text-xs font-bold ${deckActive ? "bg-[var(--accent)] text-[#06251f]" : "text-[var(--dim)]"}`}>{t.viewDeck}</button>
                </div>
                <span className="text-xs text-[var(--dim)]">{t.pendingCount(fmt(deckRemaining.length, lang))}</span>
              </div>
              {deckActive ? (
                <div className="space-y-3">
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-bold text-[var(--text)]">{t.deckTitle}</p>
                      <p className="num text-xs text-[var(--dim)]">{t.deckProgress(String(deckDecisions.length), String(deckTotal))}</p>
                    </div>
                    <div className="mt-2"><Bar pct={deckTotal > 0 ? (deckDecisions.length / deckTotal) * 100 : 0} minPct={0} /></div>
                  </div>
                  {deckCurrent ? (
                    <>
                      <div
                        key={deckCurrent.key}
                        className="relative select-none overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
                        style={{ transform: `translateX(${deckDragX}px) rotate(${deckDragX / 30}deg)`, transition: deckDragRef.current ? "none" : "transform 0.18s ease", touchAction: "pan-y" }}
                        onPointerDown={onDeckPointerDown}
                        onPointerMove={onDeckPointerMove}
                        onPointerUp={onDeckPointerEnd}
                        onPointerCancel={onDeckPointerEnd}
                      >
                        {deckDragX > 20 && <span className="absolute right-3 top-3 rounded-full px-3 py-1 text-sm font-bold" style={{ backgroundColor: "var(--accent)", color: "#06251f", opacity: Math.min(1, deckDragX / 90) }}>{t.deckProceedBtn}</span>}
                        {deckDragX < -20 && <span className="absolute left-3 top-3 rounded-full px-3 py-1 text-sm font-bold" style={{ backgroundColor: "var(--red)", color: "#2b0a0a", opacity: Math.min(1, -deckDragX / 90) }}>{t.deckRejectBtn}</span>}
                        {deckCardContent(deckCurrent)}
                      </div>
                      <div className="flex items-stretch gap-2">
                        <button type="button" aria-label={t.deckRejectAria(deckCurrent.title)} disabled={controlsDisabled} onClick={() => deckReject(deckCurrent)} className="flex-1 rounded-lg border border-[var(--red)] px-4 py-2 text-sm font-bold text-[var(--red)] disabled:opacity-40">{t.deckRejectBtn}</button>
                        <button type="button" aria-label={t.deckHoldAria(deckCurrent.title)} disabled={controlsDisabled} onClick={() => deckHold(deckCurrent)} className="flex-1 rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-bold text-[var(--dim)] disabled:opacity-40">{t.deckHoldBtn}</button>
                        <button type="button" aria-label={t.deckProceedAria(deckCurrent.title)} disabled={controlsDisabled} onClick={() => deckProceed(deckCurrent)} className="flex-1 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-bold text-[#06251f] disabled:opacity-40">{t.deckProceedBtn}</button>
                      </div>
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs text-[var(--dim)]" aria-hidden="true">
                          <span>{t.swipeHintLeft}</span>
                          <span>{t.swipeHint}</span>
                          <span>{t.swipeHintRight}</span>
                        </div>
                        <p className="flex items-start gap-1.5 text-xs leading-5 text-[var(--dim)]"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />{t.deckShield}</p>
                        <details className="group">
                          <summary className="flex cursor-pointer list-none items-center gap-1 text-xs text-[var(--dim)] [&::-webkit-details-marker]:hidden" aria-label={t.deckAboutAria}><ChevronRight className="h-4 w-4 shrink-0 transition-transform duration-200 group-open:rotate-90" aria-hidden="true" />{t.deckAboutSummary}</summary>
                          <div className="mt-1.5 space-y-1.5 pl-5 text-xs leading-5 text-[var(--dim)]">
                            <p>{t.deckAboutReject}</p>
                            <p>{t.deckAboutHold}</p>
                            <p>{t.deckAboutProceed}</p>
                            <p>{t.deckAboutSwipe}</p>
                          </div>
                        </details>
                      </div>
                    </>
                  ) : (
                    <p className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 text-sm leading-6 text-[var(--dim)]">{t.deckAllDone}</p>
                  )}
                  {deckDecisions.length > 0 && (
                    <div>
                      <p className="text-sm font-bold text-[var(--text)]">{t.deckDecidedTitle}</p>
                      <div className="mt-2 space-y-2">
                        {[...deckDecisions].reverse().map((d) => (
                          <div key={d.key} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-sm text-[var(--text)]">{d.title}</p>
                                <p className="mt-0.5 text-[11px] text-[var(--dim)]">{d.action === "proceed" ? t.deckActionProceed : d.action === "reject" ? t.deckActionReject : t.deckActionHold}{lang === "en" ? ": " : "："}{d.actionLabel}</p>
                              </div>
                              <button type="button" aria-label={t.deckUndoAria(d.title)} disabled={(d.action === "reject" || d.promoted === true) && controlsDisabled} onClick={() => deckUndo(d)} className="shrink-0 rounded-md border border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--dim)] disabled:opacity-40">{t.deckUndo}</button>
                            </div>
                            {d.kind === "oos" && consultFeedback(d.item as OutOfScopeItem)}
                            {d.kind === "oos" && enableFeedback(d.item as OutOfScopeItem)}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
              <>
              {!diagnosis.consumed && listFixableItems.length > 0 && (
                <p className="text-sm font-bold text-[var(--text)]">{t.listFixableTitle}</p>
              )}
              {!diagnosis.consumed && listFixableItems.length > 0 ? (
                <>
                  <div className="space-y-2">
                    {listFixableItems.map((item, i) => (
                      <div key={`${item.title}-${i}`} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-sm font-bold text-[var(--text)]">{item.title}</span>
                          <span className="num shrink-0 text-xs text-[var(--dim)]">{fmtDelta(item.expectedBytesDelta, lang)}</span>
                        </div>
                        <TargetFilesLine files={item.files} plain lang={lang} />
                        <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{t.currentStateLine(item.matter ?? item.title)}</p>
                        <p className="mt-1 text-xs leading-5 text-[var(--text)]">{t.changeLine(item.change)}</p>
                        <p className="mt-0.5 text-xs leading-5 text-[var(--dim)]">{t.impactLine(item.risk)}</p>
                        <p className="mt-0.5 text-xs leading-5 text-[var(--dim)]">{t.rollbackLine(itemRollback(item, lang))}</p>
                        <div className="mt-2 flex gap-2">
                          <button
                            type="button"
                            aria-label={t.excludeTitleAria(item.title)}
                            disabled={controlsDisabled}
                            onClick={() => agreeNoFix.mutate(item)}
                            className="flex-1 rounded-md border border-[var(--border)] px-3 py-1.5 text-xs font-bold text-[var(--dim)] disabled:opacity-40"
                          >
                            {t.excludeFromDiagnosis}
                          </button>
                        </div>
                        <p className="mt-1.5 text-[11px] leading-4 text-[var(--dim)]">{t.fixableNote}</p>
                      </div>
                    ))}
                  </div>
                </>
              ) : diagnosis.consumed ? null : promotedItems.length > 0 ? (
                <p className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--dim)]">{t.promotedOnlyNote}</p>
              ) : null}
              {listOutOfScopeItems.length > 0 && (
                <p className="text-sm font-bold text-[var(--text)]">{t.listOosTitle}</p>
              )}
              {listOutOfScopeItems.length > 0 && (
                <>
                  <div className="space-y-2">
                    {listOutOfScopeItems.map((o, i) => {
                      const outlook = effectiveOutlook(o);
                      const chip = outlook ? outlookChipStyle(outlook) : null;
                      const alreadyExcluded = excludedItems.some((e) => e.matter === (o.matter ?? o.title));
                      return (
                        <div key={`${o.title}-${i}`} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-bold text-[var(--text)]">{o.title}</p>
                            <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
                              {promotedChip(o)}
                              {outlook && chip && (
                                <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ color: chip.color, border: `1px solid ${chip.border}` }}>{t.outlookLabel[outlook]}</span>
                              )}
                            </div>
                          </div>
                          {(o.files && o.files.length > 0) && <TargetFilesLine files={o.files} plain lang={lang} />}
                          {o.matter && <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{t.currentStateLine(o.matter)}</p>}
                          {fixPlanBlock(o)}
                          <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{t.reasonLine(o.reason)}</p>
                          {(isConsultable(o) || isRoomMemoryDisabled(o) || !alreadyExcluded || promoteButton(o) != null) && (
                            <div className="mt-2 flex gap-2 [&>*]:min-w-0 [&>*]:flex-1">
                              {isConsultable(o) && (
                                <button type="button" aria-label={t.consultCopyAria(o.title)} onClick={() => void consult(o)} className="rounded-md border border-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent)]">{t.consultCopy}</button>
                              )}
                              {isRoomMemoryDisabled(o) && (
                                <button type="button" aria-label={t.enableCopyAria(roomMemoryChatName(o, p.checklist?.sideChatRooms ?? [], lang))} onClick={() => void copyEnableInstruction(o, p.checklist?.sideChatRooms ?? [])} className="rounded-md border border-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent)]">{t.enableCopy}</button>
                              )}
                              {promoteButton(o)}
                              {!alreadyExcluded && (
                                <button type="button" aria-label={t.excludeTitleAria(o.title)} disabled={controlsDisabled} onClick={() => excludeOutOfScope.mutate(o)} className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs font-bold text-[var(--dim)] disabled:opacity-40">{t.excludeFromDiagnosis}</button>
                              )}
                            </div>
                          )}
                          {consultFeedback(o)}
                          {enableFeedback(o)}
                        </div>
                      );
                    })}
                  </div>
                  <div className="space-y-1">
                    {listOutOfScopeItems.some((o) => o.fixPlan) && (
                      <p className="text-xs leading-5 text-[var(--dim)]">{t.oosFixPlanNote}</p>
                    )}
                    <p className="text-xs leading-5 text-[var(--dim)]">{t.oosNoActionNote(t.outlookLabel["対処不要"])}</p>
                  </div>
                </>
              )}
              </>
              )}
            </div>
          )}
          <div className="mt-3">{repairRow}</div>
          <div className="mt-3">
            <button type="button" aria-label={t.maintenanceEntryAria} onClick={openMaintenance} className="flex w-full items-center gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-left">
              <Settings className="h-5 w-5 shrink-0 text-[var(--dim)]" aria-hidden="true" />
              <span className="text-sm font-bold text-[var(--text)]">{t.maintenanceEntry}</span>
              <span className="num ml-auto shrink-0 text-sm text-[var(--dim)]">{fmt(excludedItems.length, lang)}{excludedItems.length === 1 ? t.unitItemSingular : t.unitItems}</span>
              <ChevronRight className="h-5 w-5 shrink-0 text-[var(--dim)]" aria-hidden="true" />
            </button>
          </div>
        </section>

        <section className="mt-6">
          <SectionTitle>{t.chartTitle}</SectionTitle>
          <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
            {chartData.length >= 2 ? (
              <div className="h-52 w-full" aria-label={t.chartAria}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                    <XAxis dataKey="ts" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(value: number) => fmtDay(new Date(value).toISOString(), lang, tz)} tick={{ fill: "#8b9bb0", fontSize: 11 }} />
                    <YAxis unit=" KiB" tick={{ fill: "#8b9bb0", fontSize: 11 }} width={64} />
                    <Tooltip content={<ChartPointTooltip lang={lang} tz={tz} />} />
                    <Legend formatter={(value: string) => <span style={{ color: "#e8eef4", fontSize: 12 }}>{value}</span>} />
                    <Line type="linear" dataKey="memoryKiB" name="MEMORY.md" stroke="#2dd4bf" strokeWidth={2} dot={{ r: 2 }} activeDot={{ r: 4 }} />
                    <Line type="linear" dataKey="residentKiB" name={t.chartResidentName} stroke="#5b8dd9" strokeWidth={2} dot={{ r: 2 }} activeDot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-sm leading-6 text-[var(--dim)]">{t.chartEmpty(chartData.length)}</p>
            )}
            <h3 className="mt-4 text-sm font-bold text-[var(--text)]">{t.historyTitle(fmt(data.history.length, lang), historyExpanded || historyNewest.length <= 3 ? t.historyStateAll : t.historyStateRecent)}</h3>
            <details className="group mt-1">
              <summary className="flex cursor-pointer list-none items-center gap-1 text-sm text-[var(--dim)] [&::-webkit-details-marker]:hidden" aria-label={t.historyAboutAria}><ChevronRight className="h-4 w-4 shrink-0 transition-transform duration-200 group-open:rotate-90" aria-hidden="true" />{t.historyAboutSummary}</summary>
              <p className="mt-1.5 pl-5 text-xs leading-5 text-[var(--dim)]">{t.historyNote}</p>
            </details>
            <div className="mt-3 overflow-hidden rounded-lg border border-[var(--border)]">
              <div className="grid grid-cols-3 gap-x-3 border-b border-[var(--border)] px-3 py-2 text-[11px] text-[var(--dim)]"><span>{t.historyColTime}</span><span className="text-right">{t.historyColResident}</span><span className="text-right">{t.historyColMemory}</span></div>
              {(historyExpanded ? historyNewest : historyNewest.slice(0, 3)).map((h) => (
                <div key={h.measuredAt} className="grid grid-cols-3 gap-x-3 border-b border-[var(--border)] px-3 py-2 last:border-b-0">
                  <span className="num text-xs text-[var(--text)]">{fmtDateTime(h.measuredAt, lang, tz)}{h.autoFixRan && <span className="mt-0.5 block text-[10px] font-bold text-[var(--accent)]">{t.historyAutoFix(fmt(h.fixedCount, lang))}</span>}</span>
                  <span className="num text-right text-xs text-[var(--dim)]">{fmt(h.residentBytes, lang)} B</span>
                  <span className="num text-right text-xs text-[var(--dim)]">{fmt(h.memoryBytes, lang)} B</span>
                </div>
              ))}
              {historyNewest.length === 0 && <p className="px-3 py-2 text-xs text-[var(--dim)]">{t.historyNone}</p>}
            </div>
            {historyNewest.length > 3 && (
              <button type="button" aria-label={historyExpanded ? t.historyCloseAria : t.historyShowAllAria(historyNewest.length)} onClick={() => setHistoryExpanded((v) => !v)} className="mt-2 text-xs text-[var(--dim)] underline underline-offset-2">
                {historyExpanded ? t.historyClose : t.historyShowAll(fmt(historyNewest.length, lang))}
              </button>
            )}
          </div>
        </section>

        <details className="mt-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium text-[var(--dim)]" aria-label={t.detailsSummaryAria}>{t.detailsSummary}</summary>
          <div className="mt-4 space-y-3 pb-2">
            <InventorySection title={t.invSystemFiles} summary={t.invSystemSummary(fmt(p.systemFiles.length, lang))} lang={lang}>
              <FileTable files={sortedFiles} lang={lang} tz={tz} />
              <p className="mt-2 text-xs leading-5 text-[var(--dim)]">{t.invMemoryTotal(fmt(p.memoryTotalFiles, lang), fmtBytes(p.memoryTotalBytes), fmt(p.peopleCount, lang), fmt(p.groupsCount, lang))}</p>
              <div className="mt-3 space-y-2">
                {signals.map((s) => (
                  <div key={s.key} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-medium text-[var(--text)]">{s.label}</span>
                    </div>
                    <p className="num mt-1 text-xs text-[var(--text)]">{s.status}</p>
                    {s.key !== "skills" && (s.detailLines ? (
                      <div className="mt-0.5 space-y-0.5">
                        {s.detailLines.map((line) => (
                          <p key={line} className="num text-xs leading-5 break-all text-[var(--dim)]">{line}</p>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-0.5 text-xs leading-5 break-all text-[var(--dim)]">{s.detail}</p>
                    ))}
                  </div>
                ))}
              </div>
              {!p.checklist && <p className="mt-2 text-xs leading-5 text-[var(--dim)]">{t.templateNote}</p>}
            </InventorySection>
            <InventorySection title={t.invDisk} summary={p.disk ? t.invDiskSummary(fmt(diskCategoryCount, lang)) : undefined} lang={lang}>
              {p.disk && <p className="mb-3 text-xs leading-5 text-[var(--dim)]">{t.diskNote}</p>}
              {!p.disk ? (
                <p className="text-sm text-[var(--dim)]">{t.diskNext}</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
                    <p className="text-sm font-bold text-[var(--text)]">{t.diskDownloads}</p>
                    <p className="num mt-3 text-3xl font-bold text-[var(--text)]">{fmt(p.disk.downloadsCount, lang)} <span className="text-base font-medium text-[var(--dim)]">{t.unitItems}</span></p>
                    <p className="num mt-1 text-sm text-[var(--text)]">{fmtBytes(p.disk.downloadsBytes)} <span className="text-xs text-[var(--dim)]">{lang === "en" ? "(" : "（"}{fmt(p.disk.downloadsBytes, lang)} B{lang === "en" ? ")" : "）"}</span></p>
                    <p className="mt-3 text-xs leading-5 text-[var(--dim)]">{t.diskDownloadsDesc}</p>
                    <div className="mt-2 space-y-0.5">
                      <p className="num text-xs leading-5 text-[var(--dim)]">{t.diskLocation("workspace/browser_downloads")}</p>
                      <p className="num text-xs leading-5 text-[var(--dim)]">{t.diskState(p.disk.downloadsFolderExists ? t.diskStateValue(fmt(p.disk.downloadsCount, lang), fmtBytes(p.disk.downloadsBytes)) : t.diskNoFolder)}</p>
                    </div>
                  </div>
                  <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
                    <p className="text-sm font-bold text-[var(--text)]">{t.diskAttachments}</p>
                    <p className="num mt-3 text-3xl font-bold text-[var(--text)]">{fmt(p.disk.attachmentsCount, lang)} <span className="text-base font-medium text-[var(--dim)]">{t.unitItems}</span></p>
                    <p className="num mt-1 text-sm text-[var(--text)]">{fmtBytes(p.disk.attachmentsBytes)} <span className="text-xs text-[var(--dim)]">{lang === "en" ? "(" : "（"}{fmt(p.disk.attachmentsBytes, lang)} B{lang === "en" ? ")" : "）"}</span></p>
                    <div className="mt-3 overflow-hidden rounded-lg border border-[var(--border)]">
                      <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 border-b border-[var(--border)] px-3 py-2 text-[11px] text-[var(--dim)]"><span>{t.diskColLocation}</span><span className="text-right">{t.diskColCount}</span><span className="text-right">{t.diskColSize}</span></div>
                      <div className="grid grid-cols-[1fr_auto_auto] items-baseline gap-x-3 border-b border-[var(--border)] px-3 py-2">
                        <span className="text-xs text-[var(--text)]">{t.diskMediaLibrary}<span className="num mt-0.5 block break-all text-[11px] text-[var(--dim)]">workspace/user/media_library</span></span>
                        <span className="num text-right text-xs text-[var(--text)]">{fmt(p.disk.attachmentsMediaLibraryCount, lang)} {t.unitItems}</span>
                        <span className="num text-right text-xs text-[var(--text)]">{fmtBytes(p.disk.attachmentsMediaLibraryBytes)}</span>
                      </div>
                      <div className="grid grid-cols-[1fr_auto_auto] items-baseline gap-x-3 px-3 py-2">
                        <span className="text-xs text-[var(--text)]">{t.diskUserFiles}<span className="num mt-0.5 block break-all text-[11px] text-[var(--dim)]">workspace/user/files</span></span>
                        <span className="num text-right text-xs text-[var(--text)]">{fmt(p.disk.attachmentsUserFilesCount, lang)} {t.unitItems}</span>
                        <span className="num text-right text-xs text-[var(--text)]">{fmtBytes(p.disk.attachmentsUserFilesBytes)}</span>
                      </div>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-[var(--dim)]">{t.diskAttachmentsDesc}</p>
                  </div>
                  <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
                    <p className="text-sm font-bold text-[var(--text)]">{t.diskBackups}</p>
                    {p.disk.backupsCount != null && p.disk.backupsBytes != null ? (
                      <>
                        <p className="num mt-3 text-3xl font-bold text-[var(--text)]">{fmt(p.disk.backupsCount, lang)} <span className="text-base font-medium text-[var(--dim)]">{t.unitItems}</span></p>
                        <p className="num mt-1 text-sm text-[var(--text)]">{fmtBytes(p.disk.backupsBytes)} <span className="text-xs text-[var(--dim)]">{lang === "en" ? "(" : "（"}{fmt(p.disk.backupsBytes, lang)} B{lang === "en" ? ")" : "）"}</span></p>
                        <div className="mt-3 overflow-hidden rounded-lg border border-[var(--border)]">
                          <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 border-b border-[var(--border)] px-3 py-2 text-[11px] text-[var(--dim)]"><span>{t.diskColLocation}</span><span className="text-right">{t.diskColCount}</span><span className="text-right">{t.diskColSize}</span></div>
                          <div className="grid grid-cols-[1fr_auto_auto] items-baseline gap-x-3 border-b border-[var(--border)] px-3 py-2">
                            <span className="text-xs text-[var(--text)]">{t.diskBackupsFolder}<span className="num mt-0.5 block break-all text-[11px] text-[var(--dim)]">workspace/backups</span></span>
                            <span className="num text-right text-xs text-[var(--text)]">{fmt(p.disk.backupsWorkspaceCount ?? 0, lang)} {t.unitItems}</span>
                            <span className="num text-right text-xs text-[var(--text)]">{fmtBytes(p.disk.backupsWorkspaceBytes ?? 0)}</span>
                          </div>
                          <div className="grid grid-cols-[1fr_auto_auto] items-baseline gap-x-3 px-3 py-2">
                            <span className="text-xs text-[var(--text)]">{t.diskBackupsScattered}<span className="mt-0.5 block text-[11px] text-[var(--dim)]">{t.diskBackupsScatteredNote}</span></span>
                            <span className="num text-right text-xs text-[var(--text)]">{fmt(p.disk.backupsScatteredCount ?? 0, lang)} {t.unitItems}</span>
                            <span className="num text-right text-xs text-[var(--text)]">{fmtBytes(p.disk.backupsScatteredBytes ?? 0)}</span>
                          </div>
                        </div>
                        <p className="mt-2 text-xs leading-5 text-[var(--dim)]">{t.diskBackupsDesc}</p>
                      </>
                    ) : (
                      <p className="mt-3 text-sm leading-6 text-[var(--dim)]">{t.shownNextTime}</p>
                    )}
                  </div>
                </div>
              )}
            </InventorySection>
            <InventorySection title={t.invMemoryBreakdown} summary={t.invMemorySummary(fmt(p.memoryEntryTotal, lang))} lang={lang}>
              <div className="space-y-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
                {p.memorySections.map((s) => (<div key={s.name} className="flex items-baseline justify-between"><span className="text-sm text-[var(--text)]">{s.name}</span><span className="num text-sm text-[var(--dim)]">{fmt(s.entries, lang)} {t.unitItems}</span></div>))}
                <div className="flex items-baseline justify-between border-t border-[var(--border)] pt-2"><span className="text-sm font-bold text-[var(--text)]">{t.totalLabel}</span><span className="num text-sm font-bold text-[var(--text)]">{fmt(p.memoryEntryTotal, lang)} {t.unitItems}</span></div>
              </div>
            </InventorySection>
            <InventorySection title={t.invDailyBank} lang={lang}>
              <p className="text-xs leading-5 text-[var(--dim)]">{t.dailyBankNote}</p>
              <p className="mt-3 text-sm font-bold text-[var(--text)]">{t.dailyLogsTitle}</p>
              <div className="mt-1.5 space-y-1">
                {p.dailyLogs.slice(0, 5).map((l) => (<div key={l.date} className="flex items-baseline justify-between gap-3"><span className="num text-xs text-[var(--dim)]">memory/{l.date}.md</span><span className="num text-xs text-[var(--dim)]">{t.unitCharsSuffix(fmt(l.chars, lang))}</span></div>))}
                {p.dailyLogs.length === 0 && <p className="text-xs text-[var(--dim)]">{t.dailyLogsNone}</p>}
              </div>
              <p className="mt-3 text-sm font-bold text-[var(--text)]">{t.bankTitle}</p>
              <div className="mt-1.5 space-y-1">
                {p.bankFiles.map((b) => (<div key={b.name} className="flex items-baseline justify-between gap-3"><span className="num text-xs text-[var(--dim)]">bank/{b.name}</span><span className="num text-xs text-[var(--dim)]">{t.unitCharsSuffix(fmt(b.chars, lang))}</span></div>))}
                {p.bankFiles.length === 0 && <p className="text-xs text-[var(--dim)]">{t.bankNone}</p>}
              </div>
            </InventorySection>
            <InventorySection title={t.invSideChat} summary={scChecked ? t.sideChatSummary(fmt(scMemories.length, lang)) : undefined} lang={lang}>
              {!scChecked ? (
                <p className="text-sm text-[var(--dim)]">{t.sideChatUnknown}</p>
              ) : (
                <>
                  <p className="num text-sm font-bold text-[var(--text)]">{t.sideChatCreated(fmt(scCreatedCount, lang), fmt(scTotalRooms, lang))}</p>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-xs text-[var(--dim)]">{t.sideChatTotalSize}</p>
                      <p className="num mt-0.5 text-base font-bold text-[var(--text)]">{fmtBytes(scTotalBytesCalc)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[var(--dim)]">{t.sideChatMaxFile}</p>
                      <p className="num mt-0.5 text-base font-bold text-[var(--text)]">{scMaxBytesCalc != null ? fmtBytes(scMaxBytesCalc) : t.sideChatNoneWord}</p>
                    </div>
                  </div>
                  <p className="mt-3 text-xs leading-5 text-[var(--dim)]">{t.sideChatNote}</p>
                  {scMemories.length > 0 ? (
                    <div className="mt-3 space-y-2">
                      {scMemories.map((m) => (
                        <div key={m.chatId ?? m.name} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
                          <p className="text-sm font-bold text-[var(--text)]">{m.name}{m.orphan === true && <span className="ml-1 text-xs font-medium text-[var(--amber)]">{t.sideChatOrphanSuffix}</span>}</p>
                          <div className="mt-1 flex items-baseline justify-between gap-3">
                            <span className="num text-xs text-[var(--dim)]">{t.sideChatSizeLabel(fmtBytes(m.bytes))}</span>
                            <span className="num shrink-0 text-xs text-[var(--dim)]">{t.sideChatChars(fmt(m.chars, lang))}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-sm text-[var(--dim)]">{t.sideChatNone}</p>
                  )}
                  {scChecklist?.sideChatOrphanStatus === "unknown" && scMemories.length > 0 && (
                    <p className="mt-2 text-xs leading-5 text-[var(--dim)]">{t.sideChatOrphanUnknown}</p>
                  )}
                </>
              )}
            </InventorySection>
            <InventorySection title={t.invChatLog} summary={chatLog?.status === "ok" ? t.sideChatSummary(fmt(chatLogActive.length, lang)) : undefined} lang={lang}>
              {!chatLog ? (
                <p className="text-sm text-[var(--dim)]">{t.chatLogNext}</p>
              ) : chatLog.status === "failed" ? (
                <p className="text-sm leading-6 text-[var(--dim)]">{t.chatLogFailed(chatLog.error ?? "")}</p>
              ) : (
                <>
                  <p className="text-xs leading-5 text-[var(--dim)]">{t.chatLogNote}</p>
                  <p className="num mt-1 text-xs text-[var(--dim)]">{t.chatLogMeasuredAt(fmtDateTime(data.measuredAt, lang, tz))}</p>
                  {chatLogOrdered.length > 0 ? (
                    <div className="mt-3 space-y-2">
                      {chatLogOrdered.map((c) => chatLogRow(c, chatLogMax))}
                    </div>
                  ) : (
                    <p className="mt-2 text-sm text-[var(--dim)]">{t.chatLogNone}</p>
                  )}
                  {chatLogArchived.length > 0 && (
                    <details className="mt-3">
                      <summary className="cursor-pointer text-xs font-bold text-[var(--dim)]" aria-label={t.chatLogArchivedAria(chatLogArchived.length)}>{t.chatLogArchived(fmt(chatLogArchived.length, lang))}</summary>
                      <div className="mt-2 space-y-2">
                        {[...chatLogArchived].sort((a, b) => b.itemCount - a.itemCount).map((c) => chatLogRow(c, chatLogArchivedMax))}
                      </div>
                    </details>
                  )}
                </>
              )}
            </InventorySection>
            <InventorySection title={t.invSpaces} summary={t.sideChatSummary(fmt(p.spaces.length, lang))} lang={lang}>
              <div className="space-y-2">{p.spaces.map((s) => { const isSelf = s.slug === "sisutemuzhen-duan"; const displayName = isSelf ? t.selfSpaceName : s.name; const displayNote = isSelf && (s.note === "このダッシュボード" || s.note === "このページです" || s.note === "現在のスペース" || s.note === "Current space") ? t.selfSpaceNote : s.note; return (<div key={s.slug} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5"><p className="text-sm font-bold text-[var(--text)]">{displayName}</p><p className="num mt-0.5 text-[11px] text-[var(--dim)]">{s.slug}</p>{displayNote && <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{displayNote}</p>}</div>); })}</div>
            </InventorySection>
            <InventorySection title={t.invSkills} summary={t.sideChatSummary(fmt(p.customSkills.length, lang))} lang={lang}>
              {p.customSkills.length === 0 ? (<p className="text-sm text-[var(--dim)]">{t.skillsNone(fmt(p.systemSkillsCount, lang))}</p>) : (<div className="space-y-2">{p.customSkills.map((s) => (<div key={s.name} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5"><p className="num text-sm font-bold text-[var(--text)]">{s.name}</p>{s.description && <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{s.description}</p>}</div>))}<p className="text-xs text-[var(--dim)]">{t.skillsSystemNote(fmt(p.systemSkillsCount, lang))}</p></div>)}
            </InventorySection>
            <InventorySection title={t.invCron} lang={lang}>
              <div>
                <p className="text-sm font-bold text-[var(--text)]">{t.cronAutoTitle}</p>
                <p className="num mt-0.5 text-xs text-[var(--dim)]">{diagnosisAutoScheduleLabel(diagnosisCronJob?.schedule ?? null, lang)}</p>
              </div>
              <p className="mt-4 text-sm font-bold text-[var(--text)]">{t.cronUserTitle}</p>
              <div className="mt-2 space-y-1">
                {cronUserVisible.map((c) => (<div key={c.id} className="flex items-baseline justify-between gap-3"><span className="num truncate text-xs text-[var(--dim)]">{c.id}</span><span className="num shrink-0 text-xs text-[var(--dim)]">{formatSchedule(c.schedule, lang)}{t.listSep}{c.enabled ? t.cronEnabled : t.cronDisabled}</span></div>))}
                {cronUserVisible.length === 0 && <p className="text-xs text-[var(--dim)]">{t.cronUserNone}</p>}
              </div>
              {p.cronSystem.length > 0 && <SystemCronFold items={p.cronSystem} lang={lang} />}
            </InventorySection>
            <InventorySection title={t.invProjects} summary={t.sideChatSummary(fmt(p.projects.length, lang))} lang={lang}>
              <div className="space-y-2">{p.projects.map((pr) => (<ProjectItem key={pr.slug} project={pr} lang={lang} />))}{p.projects.length === 0 && <p className="text-sm text-[var(--dim)]">{t.projectsNone}</p>}</div>
            </InventorySection>
            <InventorySection title={t.invServices} lang={lang}>
              <p className="text-xs leading-5 text-[var(--dim)]">{t.servicesNote}</p>
              <div className="mt-2 space-y-2">{p.services.map((s) => (<div key={s.name} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5"><p className="text-sm font-bold text-[var(--text)]">{s.name}</p><p className="mt-0.5 text-xs leading-5 text-[var(--dim)]">{s.note}</p></div>))}{p.services.length === 0 && <p className="text-sm text-[var(--dim)]">{t.servicesNone}</p>}</div>
            </InventorySection>
            <InventorySection title={t.invPending} summary={t.sideChatSummary(fmt(pendingChecks.length, lang))} lang={lang}>
              <p className="text-xs leading-5 text-[var(--dim)]">{t.pendingIntro}</p>
              {pendingChecks.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--dim)]">{t.pendingNone}</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {pendingChecks.map((pc) => (
                    <div key={pc.id} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <span className="text-sm font-bold text-[var(--text)]">{t.pendingStatusLabel[pc.status]}</span>
                        <span className="text-xs text-[var(--dim)]">{t.pendingKindLabel[pc.kind]}</span>
                        {pc.overdue && <span className="text-xs font-bold text-[var(--amber)]">{t.pendingOverdue}</span>}
                        {pc.reimportDetected && <span className="text-xs font-bold text-[var(--red)]">{t.pendingReimport}</span>}
                      </div>
                      <p className="num mt-1 text-xs leading-5 break-all text-[var(--text)]">{pc.targetFile}</p>
                      <p className="mt-0.5 text-xs leading-5 text-[var(--dim)]">{t.pendingOld(pc.oldText)}</p>
                      <p className="mt-0.5 text-xs leading-5 text-[var(--dim)]">{t.pendingNew(pc.newText)}</p>
                      <div className="num mt-1 space-y-0.5 text-xs leading-5 text-[var(--dim)]">
                        <p>{t.pendingCorrectedAt(fmtDateTime(pc.correctedAt, lang, tz))}</p>
                        <p>{t.pendingDeadline(fmtDateTime(pc.deadlineAt, lang, tz))}</p>
                        <p>{t.pendingLastChecked(pc.lastCheckedAt ? fmtDateTime(pc.lastCheckedAt, lang, tz) : t.pendingNotChecked)}</p>
                      </div>
                      {pc.result && <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{t.pendingResult(pc.result)}</p>}
                    </div>
                  ))}
                </div>
              )}
            </InventorySection>
            <InventorySection title={t.invReference} lang={lang}>
              {referenceInfo.length > 0 ? (
                <div className="space-y-2">
                  {referenceInfo.map((a, i) => (
                    <div key={`${a.title}-${i}`} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
                      <p className="text-sm font-bold text-[var(--text)]">{a.title}</p>
                      <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{a.detail}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[var(--dim)]">{t.referenceNone}</p>
              )}
            </InventorySection>
          </div>
        </details>
        <div className="mt-6">
          <button type="button" aria-label={t.memoryFilesEntryAria} disabled={entryDisabled} onClick={openMemoryFiles} className="flex w-full items-center gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-left disabled:opacity-40">
            <Settings className="h-5 w-5 shrink-0 text-[var(--dim)]" aria-hidden="true" />
            <span className="text-sm font-bold text-[var(--text)]">{t.memoryFilesEntry}</span>
            <span className="num ml-auto shrink-0 text-sm text-[var(--dim)]">{fmt(memoryFilesList.length, lang)}{memoryFilesList.length === 1 ? t.unitItemSingular : t.unitItems}</span>
            <ChevronRight className="h-5 w-5 shrink-0 text-[var(--dim)]" aria-hidden="true" />
          </button>
          <p className="mt-2 text-xs leading-5 text-[var(--dim)]">{t.mfEntryNote}</p>
        </div>
        <p className="mt-8 text-center text-[11px] leading-5 text-[var(--dim)]">{t.footerNote}</p>
      </main>
    </div>
  );
}
