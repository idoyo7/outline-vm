# VM 도식 코드 블록

Outline 1.12.0 포크(`vm/1.12.0`)는 코드 블록 언어가 `flow`, `seq`, `lane`, `kpis`, `badge`, `bar`이면 본문 JSON spec을 Mermaid처럼 브라우저에서 바로 그린다. spec을 고치면 키 입력마다 그림이 바뀌고, Esc로 편집이 접히며, 공유 링크와 읽기 전용 화면에는 그림만 보인다. 그리는 코드는 study-hugo 블로그의 도식 엔진이다.

## 쓰는 법

- 빈 줄에 ```` ```flow ````를 치고 **스페이스**를 누르면 블록이 된다. Enter가 아니라 스페이스다.
- 또는 코드 블록의 언어 드롭다운에서 "Flow diagram" 등을 고른다.
- API나 마크다운으로 넣은 ```` ```flow ````도 같은 블록이 된다.
- 본문은 JSON 객체다. 예시는 diagram-render의 `test/samples/*.json`을 보면 된다.

잘못된 JSON이거나 검증에 걸리면(문자열·배열 길이 상한, tone 열거값 등) Mermaid와 같은 오류 표시가 나온다. 엔진의 `token`(애니메이션) 옵션은 무시한다. 에디터는 항상 정적으로 그린다.

## 바꾼 곳

| 파일 | 내용 |
| --- | --- |
| `shared/editor/lib/vmDiagram.ts` | 언어 목록, 렌더러 레지스트리(서버는 등록하지 않아 no-op) |
| `shared/editor/lib/isCode.ts` | `isMermaid()`가 vm 언어에도 참 |
| `shared/editor/extensions/Mermaid.ts` | vm 언어면 레지스트리 렌더러 호출, 건너뛰기 키에 언어 포함, vm은 pele·LRU 캐시를 쓰지 않고 라이트박스도 열지 않음 |
| `shared/editor/lib/Lightbox.ts` | vm 블록은 라이트박스 대상에서 제외 |
| `shared/editor/lib/code.ts` | 6개 언어 등록(편집 중에는 JSON 하이라이트), 최근 사용 언어에서 제외 |
| `shared/editor/components/Styles.ts` | Mermaid 숨김·편집 전환 CSS 셀렉터를 `diagramBlockSelector()` 한 곳에서 생성 |
| `app/editor/vm/` | 브라우저 전용: 레지스트리 등록(`index.ts`), 검증(`spec.ts`), 렌더(`render.ts`), 래퍼 CSS(`vm-editor.css`), 엔진 사본(`vendor/`) |
| `app/editor/index.tsx` | 맨 위에 `import "~/editor/vm"` |
| `scripts/vm-engine-sync.sh` | 엔진 동기화 |
| `.github/workflows/vm-image.yml` | 이미지 빌드. 상류 워크플로는 지웠다 |

엔진은 `import()`로 지연 로드한다. 문서에 도식이 없으면 번들을 받지 않는다(CSP에 unsafe-eval이 없어 번들 청크만 가능).

## 엔진 동기화

`scripts/ENGINE_REF`가 가리키는 study-hugo 커밋에서 `static/flow/{flow,seq,lane}.{js,css}`와 `assets/css/custom.css`를 가져와 `app/editor/vm/vendor/`에 쓴다.

```
bash scripts/vm-engine-sync.sh [study-hugo 경로]
```

사본에만 거는 패치는 다음과 같다. 패턴이 안 맞으면 스크립트가 멈춘다.

- `build(container, {spec})`로 spec을 직접 받는다(script 태그 조립·이중 파싱 제거).
- 모듈 평가 시 자동 init, 최상위 `matchMedia`, rAF·IntersectionObserver 애니메이션 경로를 끈다(`REDUCE = true`).
- ESM `export var build`로 노출하고 `.d.ts`를 함께 만든다. 벤더 JS는 `oxlint-disable`, oxfmt 대상에서 제외한다.
- CSS의 `html.dark`를 `html:has(meta[name="color-scheme"][content="dark"])`로 치환한다(`PageTheme`이 이 메타를 바꾼다).
- custom.css의 `--vm-*` 토큰과 kpis·badge·bar 규칙은 `.vm-diagram` 범위로 좁히고, diagram-render의 `.rd-*` 배치 규칙을 붙여 `vm-components.css`로 만든다.

엔진을 올리려면 `scripts/ENGINE_REF`를 새 커밋으로 바꾸고 스크립트를 돌린 뒤 `yarn test:app app/editor/vm`을 확인한다.

## 상류 리베이스 체크리스트

```
git grep -n isMermaid          # 새 호출처가 생기면 vm 언어에도 걸리는지 판단
git grep -n 'data-language=mermaid' shared/editor/components/Styles.ts   # diagramBlockSelector 밖에 새 셀렉터가 생겼는지
cat scripts/ENGINE_REF         # 엔진 커밋
```

- `Mermaid.ts`의 `render()`와 mousedown 라이트박스 분기
- `Lightbox.ts`의 `isLightboxNode`
- `codeLanguages`(`code.ts`) 항목 충돌
- Dockerfile·Dockerfile.base·package.json·yarn.lock은 건드리지 않았다. 의존성도 추가하지 않았다.

## 이미지 빌드

Actions의 `vm-image`를 수동 실행(입력: vm 번호 N)하면 `ghcr.io/idoyo7/outline-vm:1.12.0-vm.N`을 만든다. base 이미지를 먼저 `outline-vm-base`로 push하고 그 digest를 `BASE_IMAGE`에 고정해 앱 이미지를 빌드한다. package.json 버전과 vm 렌더러 표식 문자열 검증을 통과해야 push된다. digest는 job summary에 나온다.

## 롤백

이 포크 이미지를 상류 이미지로 되돌리면 vm 블록은 일반 JSON 코드 블록으로 남는다. 마크다운에는 언어 이름과 JSON이 그대로 저장되기 때문에 데이터 손실은 없다.
