# Chrome Web Store 등록 체크리스트

전체 등록 절차를 순서대로 따라가시면 됩니다. 각 단계에서 사용할 텍스트는 `STORE_LISTING.md`에 모두 정리되어 있습니다.

---

## 사전 준비

### 1단계: 개발자 계정 등록

- [ ] [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) 접속
- [ ] Google 계정으로 로그인
- [ ] **일회성 등록비 5달러(USD)** 결제 (신용카드)
  - 평생 1회만 결제
  - 결제 후 즉시 활성화

### 2단계: 개인정보 처리방침 호스팅

Web Store는 개인정보 처리방침의 **공개 URL**을 요구합니다. 옵션:

- [ ] **옵션 A — GitHub Pages** (가장 쉬움, 무료)
  ```bash
  # 1. PRIVACY_POLICY.md를 GitHub 저장소에 push
  # 2. Settings → Pages → main 브랜치 활성화
  # 3. URL: https://jjjh7401.github.io/AI-Photobooth_v7/PRIVACY_POLICY.html
  ```
- [ ] **옵션 B — Notion 공개 페이지** (마크다운 그대로 붙여넣기)
- [ ] **옵션 C — 자체 도메인** (있는 경우)

### 3단계: 그래픽 자료 준비

다음 파일들을 미리 준비:

- [ ] **스토어 아이콘** 128×128 PNG (`icons/icon128.png` 그대로 사용 가능)
- [ ] **작은 프로모 타일** 440×280 PNG/JPG (필수)
- [ ] **스크린샷** 1280×800 또는 640×400 PNG/JPG (1~5장)
- [ ] (선택) **큰 프로모 타일** 920×680 PNG/JPG
- [ ] (선택) **마키 프로모 타일** 1400×560 PNG/JPG

스크린샷 캡처 방법 (macOS):
```
Cmd+Shift+4 → 스페이스바 → 사이드 패널 클릭 → PNG 저장
```

크기 조정이 필요한 경우 [Squoosh](https://squoosh.app/) 또는 Preview 앱 사용.

---

## 패키지 만들기

### 4단계: 확장 ZIP 패키징

```bash
cd "/Users/studiox/Documents/Claude/Projects/AI Photobooth Extention/chrome-extension"

# .DS_Store, *.md 등 불필요한 파일 제외
zip -r ../ai-photobooth-extension-v1.0.0.zip . \
  -x "*.DS_Store" "*.md" "STORE_LISTING.md" "WEB_STORE_CHECKLIST.md" "PRIVACY_POLICY.md"
```

배포용 ZIP 파일에는 다음만 포함되어야 합니다:
- `manifest.json`
- 모든 `.js` 파일
- `*.html`, `*.css`
- `icons/` 폴더
- `lib/` 폴더

배포에 필요 없는 항목 (제외):
- `*.md` (README, PRIVACY_POLICY 등 — 문서)
- `.git/`, `.DS_Store`
- 개발용 스크립트

### 5단계: ZIP 사전 검증

업로드 전 로컬에서 마지막 확인:

- [ ] `chrome://extensions/`에서 확장 삭제
- [ ] ZIP을 풀어 새 폴더에 압축 해제
- [ ] 압축 해제된 폴더로 다시 "Load unpacked"
- [ ] 모든 기능 동작 테스트 (Gemini / Flow / ChatGPT 모두)
- [ ] 콘솔에 에러 없는지 확인

---

## 스토어 등록

### 6단계: 새 항목 등록

1. [Developer Dashboard](https://chrome.google.com/webstore/devconsole) → **"새 항목"**
2. ZIP 파일 업로드
3. 자동 검증 결과 확인 (manifest 오류 등)

### 7단계: 스토어 정보 입력

`STORE_LISTING.md`의 텍스트를 복사해서 입력:

#### 제품 세부 정보 탭
- [ ] **제품 이름** (위 파일의 "확장 프로그램 이름")
- [ ] **요약** (위 파일의 "짧은 설명", 132자)
- [ ] **자세한 설명** (위 파일의 "자세한 설명")
- [ ] **카테고리**: Productivity
- [ ] **언어**: 한국어 (기본)

#### 그래픽 자료 탭
- [ ] 아이콘 128×128 업로드
- [ ] 작은 프로모 타일 440×280 업로드 (필수)
- [ ] 스크린샷 1~5장 업로드
- [ ] (선택) 큰 프로모 타일 / 마키 타일

#### 추가 필드 탭
- [ ] **공식 URL**: GitHub 저장소
- [ ] **고객지원 URL** 또는 이메일
- [ ] **프로모션 동영상** (YouTube 링크, 선택)

### 8단계: 개인정보 보호 관행

이 섹션이 가장 까다롭습니다. `STORE_LISTING.md`의 "데이터 사용 공개" 표를 참고:

#### 단일 목적
- [ ] 단일 목적 진술 입력 (위 파일 참조)

#### 권한 사용 정당화
각 권한마다 사유 입력:
- [ ] `<all_urls>` 호스트 권한
- [ ] `scripting`
- [ ] `tabs`
- [ ] `storage`
- [ ] `clipboardWrite` / `clipboardRead`
- [ ] `sidePanel`
- [ ] `activeTab`

#### 원격 코드 사용
- [ ] **"아니요"** 선택 (모든 코드가 패키지 내에 있음)

#### 데이터 사용
사용자 데이터 처리 여부:
- [ ] 인증 정보 (API 키): **수집** 체크 → 용도 입력
- [ ] 업로드 파일 (이미지): **수집** 체크 → 용도 입력
- 그 외 모두 미체크

#### 인증 사항 (3가지 모두 체크)
- [ ] "본인은 사용자 데이터를 승인된 사용 사례를 위해서만 사용 또는 양도합니다"
- [ ] "본인은 사용자 데이터를 승인된 사용 사례와 무관한 목적으로 양도하지 않습니다"
- [ ] "본인은 사용자 데이터를 신용 평가 또는 대출 결정과 같은 목적으로 사용하지 않습니다"

#### 개인정보 처리방침 URL
- [ ] 2단계에서 호스팅한 URL 입력

### 9단계: 배포 설정

- [ ] **가시성**: 공개(Public) 추천
- [ ] **지역**: 모든 지역 또는 특정 국가
- [ ] **가격**: 무료(Free)

### 10단계: 제출

- [ ] **"검토를 위해 제출"** 클릭

---

## 검토 대기

- 일반적으로 **3시간 ~ 5일** 소요
- `<all_urls>` 사용 시 추가 심사로 더 오래 걸림 (보통 7~14일)
- 결과는 등록한 이메일로 통보

### 검토 통과 시

- 스토어 페이지가 즉시 게시됨
- URL 형식: `https://chrome.google.com/webstore/detail/[item-name]/[item-id]`

### 거부된 경우

거부 이메일에 사유가 명시됩니다. 가장 흔한 거부 사유:

#### 거부 사유 1: "Single Purpose" 위반
- **증상**: "Your item has been rejected for violating Single Purpose Policy"
- **해결**: STORE_LISTING.md의 단일 목적 진술을 더 구체적으로 작성. 여러 기능을 나열하지 말고 한 가지 핵심 능력에 집중.

#### 거부 사유 2: "Excessive Permissions"
- **증상**: 권한이 단일 목적에 비해 과하다
- **해결**: 각 권한마다 명확한 사유 작성. 특히 `<all_urls>`는 "사용자 명시적 드래그 액션 시에만" 임을 강조.

#### 거부 사유 3: "Misleading Description"
- **증상**: 설명과 실제 기능이 다름
- **해결**: 스크린샷을 실제 동작과 일치시키고, 과장된 표현(최고, 최강 등) 제거.

#### 거부 사유 4: "Privacy Policy Issues"
- **증상**: 개인정보 처리방침 URL이 접근 불가 또는 내용 부족
- **해결**: PRIVACY_POLICY.md를 호스팅한 URL이 익명/시크릿 모드에서도 열리는지 확인.

#### 거부 사유 5: "Third-party Branding"
- **증상**: 스크린샷이나 이름에 Google/OpenAI 로고가 포함되어 있어 인증된 도구로 오인할 수 있다
- **해결**: 이름과 설명에 "non-official", "community-built", 또는 "third-party integration" 명시. 스크린샷에서 로고 강조 안 함.

---

## 게시 후 관리

### 사용량 통계
- Developer Dashboard → 통계
- 설치 수 / 활성 사용자 / 평점 / 리뷰

### 업데이트 배포
1. `manifest.json`의 `version` 증가 (예: `1.0.0` → `1.0.1`)
2. ZIP 다시 패키징
3. Dashboard → 해당 항목 → "새 패키지 업로드"
4. 검토 후 자동 배포 (~2시간)

### 사용자 리뷰 응답
- 모든 리뷰에 응답 권장 (특히 부정 리뷰)
- 평점 4.0 이상 유지 시 검색 노출도 ↑

---

## 추가 팁

### 검토 통과 확률을 높이는 요령

1. **정확한 스크린샷**: 1280×800 정확한 픽셀 (작은 차이도 거부 사유)
2. **상세한 자세한 설명**: 최소 1000자 이상, 기능별로 섹션 분리
3. **명확한 권한 사유**: 한 줄짜리 "필요해서"는 거부됨. 구체적 사용 시나리오 제시
4. **개인정보 처리방침 페이지**: HTTPS, 시크릿 창에서도 접근 가능
5. **첫 제출은 unlisted로**: 거부 시 이력이 남음. unlisted로 제출 → 통과 후 public 전환 권장

### 자주 사용되는 영어 표현 (영문 description 작성 시)

- "AI image prompt generator and automation helper"
- "One-click delivery to Gemini, Google Flow, and ChatGPT"
- "Brand-protected product photography"
- "Pixel-perfect product identity preservation"
- "Slate.js / ProseMirror direct injection"

---

## 이 체크리스트의 출처

- [Chrome Extensions 시작하기 — Hello World](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world?hl=ko)
- [Chrome Web Store 게시 가이드](https://developer.chrome.com/docs/webstore/publish?hl=ko)
- [Web Store 프로그램 정책](https://developer.chrome.com/docs/webstore/program-policies/?hl=ko)
- [개인정보 처리방침 가이드](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy?hl=ko)
