# 생기부 작성 도우미

고등학교 학교생활기록부 특기사항(자율·자치, 동아리, 진로, 행동특성, 교과 세특) 작성을 돕는 웹앱입니다.
설치 없이 브라우저(Chrome/Edge)에서 동작하며, **학생 데이터는 각 교사의 브라우저 안에만 저장**되고 서버로 전송되지 않습니다.

기획 문서: [PRD.md](PRD.md)

## 개발

```powershell
npm install
npm run dev        # 개발 서버 (http://localhost:5173)
npm test           # 단위 테스트
npm run build      # 배포용 파일 생성 → dist/
npm run preview    # 빌드 결과 미리보기 (http://localhost:5199)
```

## 배포

`npm run build`로 만든 `dist/` 폴더를 GitHub Pages, Cloudflare Pages, Netlify 같은 정적 호스팅에 그대로 올리면 됩니다.
서버·DB가 필요 없습니다.

## 폴더 구조

- `src/shared/` — 바이트 계산, 금지어 규칙, AI 요청문, 명단 파싱 등 핵심 로직 (테스트: `tests/`)
- `src/platform/` — 브라우저 저장소(IndexedDB), 파일 가져오기/내보내기, 클립보드
- `src/*.tsx` — 화면
