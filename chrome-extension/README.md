# AI Photobooth — Chrome Extension

원본 [AI-Photobooth_v7](https://github.com/jjjh7401/AI-Photobooth_v7)의
**프롬프트 엔지니어링 로직**(2-모드 시스템 프롬프트, BEAUTY/COMPOSITION 분기, Stadium Tiering)을
크롬 확장으로 포팅한 버전입니다. 이미지 생성은 직접 하지 않고, 생성된 프롬프트와 업로드한 이미지를 **Gemini** 또는 **Google Flow**에 자동 주입합니다.

## 폴더 구조

```
chrome-extension/
├── manifest.json
├── background.js              ← service worker, 메시지 라우터
├── sidepanel.html / .css / .js  ← 메인 UI
├── options.html / .js         ← Gemini API 키 입력
├── content-gemini.js          ← gemini.google.com 자동화
├── content-flow.js            ← labs.google/fx/tools/flow 자동화
├── lib/
│   ├── system-prompt.js       ← 원본 SYSTEM_PROMPT v2.0
│   └── prompt-generator.js    ← Gemini REST 호출 + 모드 분기
└── icons/  (16/48/128 PNG)
```

## 설치 (개발자 모드)

1. 크롬에서 `chrome://extensions/` 진입
2. 우측 상단 **"개발자 모드"** 토글 ON
3. **"압축해제된 확장 프로그램을 로드합니다"** 클릭
4. 이 `chrome-extension/` 폴더를 선택
5. 툴바의 퍼즐 아이콘 → AI Photobooth 핀 고정

## 초기 설정

1. 확장 카드의 "세부정보" → **"확장 프로그램 옵션"** 또는 사이드 패널 하단 ⚙ Options 클릭
2. [Google AI Studio — API Keys](https://aistudio.google.com/apikey)에서 API 키 발급
3. 옵션 페이지에 키 붙여넣기 → Save

## 사용 흐름

1. 툴바의 확장 아이콘 클릭 → 우측 사이드 패널 열림
2. **모드 선택**: BEAUTY (라이프스타일) / COMPOSITION (그리드)
3. **제품 사진 업로드** (필수, 클릭/드롭/붙여넣기)
4. (선택) 참고 이미지, BG 이미지/색상, 컨셉 텍스트, 비율, 조명, 수량 입력
5. **"GENERATE PROMPT"** 클릭 → Gemini API가 시스템 프롬프트 v2.0 기반으로 정제된 프롬프트 생성
6. 프롬프트 검토/수정 (textarea 직접 편집 가능)
7. **"▶ Send to Gemini"** 또는 **"▶ Send to Flow"**
   - 해당 사이트 탭이 없으면 새로 열림
   - 콘텐츠 스크립트가 이미지를 첨부하고 프롬프트를 입력
   - Send/Generate 버튼을 자동 클릭
   - 진행 상태가 사이드 패널 하단 로그에 표시

## 트러블슈팅

### "프롬프트 생성 실패: Gemini API 400/403"
- API 키가 잘못되었거나 요금제에서 해당 모델 사용 불가
- `lib/prompt-generator.js`의 `PRIMARY_MODEL`을 `gemini-2.5-flash`로 바꿔 테스트

### "Send 버튼을 찾지 못함"
- Gemini/Flow의 DOM이 업데이트된 경우 → `content-gemini.js` 또는 `content-flow.js`의 `SELECTORS` 객체를 최신 셀렉터로 수정 후 확장 리로드
- 디버그: 해당 사이트에서 DevTools 열고 `[Photobooth/...]` 로그 확인

### 이미지 첨부 실패
- 일부 사이트는 보안 정책으로 file input 직접 조작을 차단할 수 있음
- 이 경우 `content-gemini.js`는 paste fallback을 자동 시도
- Flow는 fallback이 없으므로, 텍스트만 자동 입력되면 이미지는 사용자가 수동 첨부 필요

### 사이드 패널이 안 열림
- Chrome 114+ 필요 (`chrome://version` 확인)
- 확장 카드에서 ⟳ 새로고침 후 재시도

### 변경 사항 반영
- 코드 수정 후 `chrome://extensions/`에서 카드의 ⟳ 버튼 클릭
- 사이드 패널은 닫고 다시 열어야 새 코드 적용

## 알려진 제약

- **이미지 회수 미구현**: 현재 버전은 단방향(주입)만. Gemini/Flow의 응답 이미지를 사이드 패널로 다시 가져오는 기능은 v0.2에서 추가 예정.
- **History 미구현**: 원본의 히스토리 사이드바는 일단 제외. 필요 시 `chrome.storage.local` + IndexedDB로 추가 가능.
- **Drawing 마크업 도구 미구현**: 원본의 ImageModal(브러시/박스/화살표/텍스트로 빨간 마크 후 AI에 수정 지시) 기능은 이번 v0.1에서 제외.

## 핵심 디자인 결정

| 항목 | 결정 | 이유 |
|---|---|---|
| API 키 보관 | `chrome.storage.local` (사용자 입력) | 빌드 타임 주입은 키 노출 위험 |
| UI 형태 | Side Panel (MV3) | popup은 포커스 잃으면 닫힘 |
| 이미지 생성 | Gemini/Flow에 위임 | 사용자의 기존 구독/쿼터 활용 |
| 빌드 | 빌드 단계 없음 (vanilla JS) | 개발자 모드에서 즉시 로드 가능 |
| Gemini SDK | 미사용 (REST `fetch()`) | 번들링 회피 |
