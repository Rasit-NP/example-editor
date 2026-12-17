# example-editor

한국어학 논문의 예문 번호와 참조를 자동으로 맞추는 웹 에디터입니다. 예문의 순서가 바뀌면 예문 번호와 본문의 참조 번호가 함께 바뀝니다.

- 사이트: https://rasit-np.github.io/example-editor/
- 최신 릴리스: https://github.com/Rasit-NP/example-editor/releases/latest

## 어떻게 만들었는지

- TypeScript, Vite, Tiptap, Vitest를 씁니다. 화면 프레임워크와 서버는 없습니다.
- 원고는 브라우저에서 파일로 저장하며 서버로 올라가지 않습니다. 비정상 종료에 대비한 복구본만 브라우저 안에 따로 남깁니다.
- `main`에 병합하면 GitHub Pages에 자동으로 배포됩니다.

## 시작하기

Node.js 22에서 실행합니다.

```sh
npm ci
npm run dev
```

나머지 명령은 [`AGENTS.md`](AGENTS.md)의 "명령어" 절에 있습니다.

## 문서 안내

| 문서 | 내용 |
|---|---|
| [`docs/PRODUCT.md`](docs/PRODUCT.md) | 왜 만드는지, 누가 쓰는지, 무엇을 우선하는지 |
| [`docs/SCOPE.md`](docs/SCOPE.md) | 무엇을 만들고 무엇을 만들지 않는지 |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | 모든 결정과 그 상태 |
| [`docs/SPEC.md`](docs/SPEC.md) | 용어, 번호·참조 규칙, 기능 명세, 수용 시나리오 |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | 설계 원칙, 데이터 모델, 모듈 구조, 저장·배포, 테스트 전략 |
| [`AGENTS.md`](AGENTS.md) | 작업 절차와 규칙, 명령어 |
| [로드맵 이슈](https://github.com/Rasit-NP/example-editor/issues/45) | 작업 순서, 진행 상황, 버전별 계획 |
