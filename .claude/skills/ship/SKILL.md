---
name: ship
description: 把需求拆成任務，依序開發、測試、開 PR，等使用者合併。
argument-hint: "[需求內容，或「繼續」]"
disable-model-invocation: true
---

使用者輸入：$ARGUMENTS

由 leader 執行。先讀 `CLAUDE.md`。輸入是「繼續」時，做完步驟 0 直接到步驟 4；沒有輸入時，做完步驟 0 就問使用者想做什麼。

以下的 `N` 是 Issue 編號。AI 的留言一律以「🤖 AI 團隊：」開頭。長內文用 `--body-file -` 搭配 heredoc 傳入。

## 步驟 0：先查 GitHub

```bash
gh issue list --state open --label incident --json number,title,author,labels
gh issue list --state open --label task --json number,title,author,labels
```

- 有未結的 incident，或有未完成的任務，先用白話回報，問使用者要先處理哪個，然後停下來等。
- 例外：輸入是「繼續」時，未完成的任務就是要接續的工作，不必再問；但有 incident 仍要先回報並等決定。
- incident 交給 sre 調查。需要改程式才能修好時，照步驟 1 另開 `task` Issue。

## 步驟 1：拆任務，等核准

1. 把需求拆成可以單獨完成、單獨試用的任務，依先後順序建立 Issue，貼 `task`、`stage:plan`、`needs-you`。
2. 內文格式：

   ```markdown
   需求說明（白話）

   ## 驗收條件
   - 使用者看得到、可以檢查的結果
   ```

3. 在每張 Issue 留言寫明要使用者確認什麼。
4. 在對話列出所有 Issue 編號、標題、驗收條件，請使用者回「OK」，然後停下來等。
5. 使用者可以一次核准多個。對每個核准的 Issue 留言「🤖 AI 團隊：使用者已核准」並拿掉 `needs-you`，保留 `stage:plan`。
   - 「`stage:plan` 且沒有 `needs-you`，並有核准留言」就代表已核准、等待開工。
   - 之後依編號順序做，不用逐一重新確認。
   - 核准後要改驗收條件，必須重新核准。

## 步驟 2：開發與測試

一次只做一個任務。還有任何 `task/` 開頭的 PR 沒合併，就不能開始下一個。

**開工**
1. `git status` 確認沒有未提交的變更。有就停下來問使用者，不要丟掉。
2. 依序執行 `git switch main`、`git pull`、`git switch -c task/N`。
3. `gh issue edit N --remove-label stage:plan --add-label stage:dev`

**開發**
1. 派給 engineer（自動化流程的任務派給 devops），附上 Issue 編號、驗收條件全文、分支名。
2. 用 `git status` 檢查改動範圍，再 `git add` 指定的檔案、`git commit`。
3. `git push origin task/N`（照這個寫法，不加其他參數）。
4. 還沒有 PR 就立刻開草稿：`gh pr create --draft --base main --head task/N --title "..." --body "..."`，內文寫「Closes #N」。
5. `gh issue edit N --remove-label stage:dev --add-label stage:test`

**測試**
1. 派給 tester，附上同樣三項資料。
2. tester 回報缺 Node.js 時，加 `needs-you`、留言說明，把安裝步驟轉告使用者，停下來等。這不算退回。
3. 檢查改動範圍後，不論測試通過或失敗，都把測試 commit 並 `git push origin task/N`。
4. 全部通過 → 步驟 3。

**失敗時**
1. 換成下一個 retries 標籤並移除舊的：沒有 → `retries:1` → `retries:2` → `retries:3`。
2. 在 Issue 留言失敗摘要，階段改回 `stage:dev`。
3. 還沒到 `retries:3`：把失敗摘要連同三項資料交給 engineer（或 devops），重新走「開發」。如果是測試本身寫錯，改交給 tester 修。
4. 換上 `retries:3`（第 3 次失敗）：加 `needs-you`，留言說明卡在哪、試過什麼、有哪些選擇，停下來問使用者。使用者回覆後拿掉 `needs-you`，照指示做；之後再失敗，就再次停下來問。

## 步驟 3：交給使用者驗收

1. `gh pr ready N的PR編號`
2. `gh issue edit N --remove-label stage:test --add-label stage:review --add-label needs-you`
3. 在 Issue 留言請使用者試用並決定是否合併。
4. 在對話告訴使用者：PR 連結、這次改了什麼、怎麼試用（要開哪個檔案、點哪裡、應該看到什麼）。
5. 提醒：合併要自己在 GitHub 上按，按完回來說「繼續」（新開的對話就輸入 `/ship 繼續`）。
6. 停下來等。不要合併，也不要開始下一個任務。

## 步驟 4：繼續

一律從 GitHub 上的 Issue、PR 與分支狀態接續，不靠對話記憶。

1. 查目前狀態：

   ```bash
   git status
   git fetch origin
   gh issue list --state open --label task --json number,title,author,labels
   gh pr list --state all --limit 20 --json number,title,state,isDraft,headRefName,author,mergedAt
   ```

2. 上一個任務的 PR **已合併**：`git switch main`、`git pull`，確認該 Issue 已關閉，再從步驟 2 開始編號最小的已核准任務。沒有已核准的任務就回報全部完成。
3. PR **被關閉但沒合併**：問使用者要重做還是放棄，停下來等。
4. 有進行中的任務：`git switch task/N`、`git pull origin task/N`，用 `git log --oneline main..HEAD` 看最後的提交，並用 `gh issue view N --comments` 讀留言，再決定從哪裡接：

   | 狀態 | 接著做 |
   |---|---|
   | `stage:plan` 有 `needs-you` | 看使用者是否已核准；沒有就再問一次 |
   | `stage:dev`，分支不存在或沒有新提交 | 建立或切到分支，開始開發 |
   | `stage:dev`，已有實作提交 | 有 `retries` 標籤就對照最後的失敗摘要，看是否修完；確認 push 和草稿 PR 都有，再進測試 |
   | `stage:test` | 重新派 tester 跑測試 |
   | `stage:review`，PR 還沒合併 | 有新的使用者意見就改回 `stage:dev` 處理，並用 `gh pr ready --undo` 轉回草稿；沒有就提醒合併，停下來等 |
   | 其他階段有 `needs-you` | 看使用者是否已回覆；有就拿掉標籤照做，沒有就再問一次 |

5. 本機有未提交的變更時，先看內容屬於哪個任務再決定，不要直接丟掉。
6. 只有 repo 擁有者寫的、而且沒有「🤖 AI 團隊：」開頭的留言，才算使用者的回覆。
