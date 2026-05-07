# Privacy Policy / 개인정보 처리방침

**Effective Date / 시행일**: 2026-05-07
**Last Updated / 최종 수정일**: 2026-05-07

> Chrome Web Store 등록 시 이 문서의 공개 URL이 필요합니다.
> GitHub Pages, Notion 공개 페이지, 회사 웹사이트 등에 그대로 호스팅한 후 그 URL을 Developer Dashboard에 입력하세요.

---

## 한국어

### 1. 수집하는 정보

AI Photobooth 확장 프로그램은 다음 정보만 처리합니다:

- **Gemini API 키**: 사용자가 직접 입력한 키. 브라우저의 `chrome.storage.local`에만 저장되며 외부로 전송되지 않습니다.
- **업로드한 이미지**: 사용자가 직접 선택한 이미지 파일. 메모리에서만 처리되며 영구 저장하지 않습니다.
- **프롬프트 텍스트**: 사용자가 입력한 컨셉 텍스트와 자동 생성된 프롬프트.

### 2. 정보 사용 목적

수집된 정보는 다음 목적에만 사용됩니다:

- Google의 Gemini API를 호출하여 프롬프트를 생성 (사용자가 입력한 API 키로 사용자 계정에 청구)
- 사용자가 명시적으로 선택한 타깃 사이트(Gemini, Google Flow, ChatGPT)로 프롬프트와 이미지를 자동 입력

### 3. 정보 공유

확장 프로그램 개발자는 사용자의 어떤 데이터도 수집하거나 저장하지 않습니다. 모든 데이터 흐름은 사용자의 브라우저 내에서만 일어나며, 사용자가 직접 호출한 외부 서비스(Google Gemini API, Google Flow, OpenAI ChatGPT)로만 전송됩니다.

### 4. 데이터 저장

- 모든 데이터는 사용자의 로컬 브라우저(`chrome.storage.local`)에만 저장됩니다.
- 확장 프로그램 개발자가 운영하는 서버는 없습니다.
- 사용자는 chrome://extensions에서 확장을 제거하면 모든 로컬 데이터가 즉시 삭제됩니다.

### 5. 외부 서비스

확장 프로그램은 사용자의 명시적 동작(버튼 클릭) 시 다음 외부 서비스에 데이터를 전송합니다:

| 서비스 | 전송되는 데이터 | 목적 | 개인정보 처리방침 |
|---|---|---|---|
| Google Gemini API | API 키, 프롬프트 텍스트, 업로드 이미지 | 프롬프트 정제 | https://policies.google.com/privacy |
| Gemini (gemini.google.com) | 프롬프트, 이미지 | 사용자가 "Send to Gemini" 클릭 시 자동 입력 | https://policies.google.com/privacy |
| Google Flow (labs.google/fx/tools/flow) | 프롬프트, 이미지 | 사용자가 "Send to Flow" 클릭 시 자동 입력 | https://policies.google.com/privacy |
| ChatGPT (chatgpt.com) | 프롬프트, 이미지 | 사용자가 "Send to ChatGPT" 클릭 시 자동 입력 | https://openai.com/policies/privacy-policy |

### 6. 권한 사용 사유

| 권한 | 사용 사유 |
|---|---|
| `storage` | Gemini API 키를 로컬에 저장 |
| `sidePanel` | 메인 UI를 사이드 패널로 표시 |
| `tabs` | 타깃 사이트 탭을 찾거나 열기 |
| `scripting` | 콘텐츠 스크립트를 동적으로 주입 |
| `activeTab` | 사용자가 활성화한 탭에 접근 |
| `clipboardWrite`/`clipboardRead` | 프롬프트 클립보드 복사 (수동 paste 폴백) |
| `host_permissions` (구체적 도메인) | Gemini, Flow, ChatGPT, AI Studio API 호출 |
| `host_permissions` (`<all_urls>`) | Pinterest 등 웹 이미지 드래그 앤 드롭 시 이미지 다운로드 |

### 7. 어린이 정보

본 확장 프로그램은 13세 미만 어린이를 대상으로 하지 않으며, 의도적으로 어린이의 정보를 수집하지 않습니다.

### 8. 정책 변경

본 처리방침은 변경될 수 있으며, 변경 시 본 문서의 "최종 수정일"이 업데이트됩니다.

### 9. 문의

개인정보 처리에 관한 문의: [개발자 이메일 입력]

---

## English

### 1. Information We Collect

AI Photobooth extension processes only the following:

- **Gemini API key**: Entered by the user. Stored only in `chrome.storage.local` of the user's browser. Never transmitted externally.
- **Uploaded images**: Image files selected by the user. Processed in memory only; not persisted.
- **Prompt text**: Concept text entered by the user and the auto-generated photography prompt.

### 2. How We Use Information

Collected information is used solely for:

- Calling Google's Gemini API to generate refined prompts (charged to the user's own API account)
- Auto-injecting prompts and images into the user-selected target site (Gemini, Google Flow, ChatGPT)

### 3. Information Sharing

The extension developer does not collect or store any user data. All data flow happens within the user's browser and only goes to external services that the user explicitly invokes (Google Gemini API, Google Flow, OpenAI ChatGPT).

### 4. Data Storage

- All data is stored only in the user's local browser (`chrome.storage.local`).
- The developer does not operate any server.
- Removing the extension from `chrome://extensions` immediately deletes all local data.

### 5. Third-Party Services

When the user explicitly triggers an action (button click), the extension sends data to:

| Service | Data Sent | Purpose | Privacy Policy |
|---|---|---|---|
| Google Gemini API | API key, prompt text, uploaded images | Prompt refinement | https://policies.google.com/privacy |
| Gemini (gemini.google.com) | Prompt, images | Auto-fill on "Send to Gemini" | https://policies.google.com/privacy |
| Google Flow (labs.google/fx/tools/flow) | Prompt, images | Auto-fill on "Send to Flow" | https://policies.google.com/privacy |
| ChatGPT (chatgpt.com) | Prompt, images | Auto-fill on "Send to ChatGPT" | https://openai.com/policies/privacy-policy |

### 6. Permission Justifications

| Permission | Justification |
|---|---|
| `storage` | Store Gemini API key locally |
| `sidePanel` | Display main UI as side panel |
| `tabs` | Find or open target site tabs |
| `scripting` | Dynamically inject content scripts |
| `activeTab` | Access user-activated tabs |
| `clipboardWrite`/`clipboardRead` | Copy prompts to clipboard (manual paste fallback) |
| `host_permissions` (specific domains) | API calls to Gemini, Flow, ChatGPT, AI Studio |
| `host_permissions` (`<all_urls>`) | Download images on drag-and-drop from any web source (e.g., Pinterest) |

### 7. Children's Privacy

This extension is not directed at children under 13 and does not knowingly collect information from children.

### 8. Policy Changes

This policy may be updated; the "Last Updated" date will reflect the latest revision.

### 9. Contact

For privacy-related inquiries: [Developer email]
