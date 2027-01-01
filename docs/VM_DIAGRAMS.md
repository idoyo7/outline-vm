# VM 도식 코드 블록

Outline 1.14.1 포크(`vm/1.14.1`)는 코드 블록 언어가 `flow`, `seq`, `lane`, `kpis`, `badge`, `bar`이면 본문 JSON spec을(`svg`는 SVG 원문을) Mermaid처럼 브라우저에서 바로 그린다. spec을 고치면 키 입력마다 그림이 바뀌고, Esc로 편집이 접히며, 공유 링크와 읽기 전용 화면에는 그림만 보인다. 그리는 코드는 study-hugo 블로그의 도식 엔진이다.

## 쓰는 법

- 빈 줄에 ```` ```flow ````를 치고 **스페이스**를 누르면 블록이 된다. Enter가 아니라 스페이스다.
- 또는 코드 블록의 언어 드롭다운에서 "Flow diagram" 등을 고른다.
- API나 마크다운으로 넣은 ```` ```flow ````도 같은 블록이 된다.
- `svg`를 뺀 블록의 본문은 JSON 객체다. 예시는 diagram-render의 `test/samples/*.json`을 보면 된다.

잘못된 JSON이거나 검증에 걸리면(문자열·배열 길이 상한, tone 열거값, seq 참여자 참조, lane 축·col 범위 등) Mermaid와 같은 오류 표시가 나온다. 검증 내용:

- seq: 단계는 `msg: ["from","to"]`, `note: [id...]`(+`lines` 또는 `label`), `alt`(+`steps`, `elseSteps`) 중 하나이고, 참조하는 id는 `participants`에 있어야 한다.
- lane 막대에 커서를 올리면 레인 이름과 구간 값이 상자로 뜬다. 레인에 구간이 2~8개면 모든 구간의 줄을 나열하고 올린 구간에 `▸`를 붙인다(상자가 그림에 안 들어가면 올린 구간만 보여 주고, 필요하면 제목도 생략하며, 그래도 안 되면 글자를 줄인다)(`aria-label`에는 올린 구간의 글만). 구간의 문자열 `tip`이 그 구간의 줄을 대신하고, 없으면 linear는 `라벨 · sub · 값`(스펙에 적힌 숫자 그대로, 시작 0이면 `끝단위`, 아니면 `시작~끝단위 (+폭단위)`; 라벨·sub에 이미 있는 숫자는 값에서 뺀다), category는 `열 이름 · 라벨 · sub`로 만든다.
- lane: 축 `kind`는 `category`(`cols` 필수, 세그먼트는 `col`이 0..cols-1) 또는 `linear`(`max`는 0.001..1e15, `ticks`는 0..max 숫자, 세그먼트는 `0 <= start <= end <= max의 10배`(블로그 spec의 최대 비율은 1.0), category 세그먼트 `w`는 0 초과 cols 개수 이하, `markers`는 linear 전용이고 `at`은 0..max). linear 막대가 max를 넘는 것은 기존대로 허용한다.
- bar: `a`, `b`는 유한한 숫자. 숫자 문자열("52.2")은 diagram-render가 단항 `+`로 받아 왔으므로 허용하고, null·불리언·빈 문자열은 거부한다.
- flow: 모든 노드에 `id`가 필수이고 비어 있지 않은 문자열이어야 한다(없거나 빈 문자열·숫자는 거부. 엔진은 숫자 id도 그렸지만 seq와 맞춰 엄격하게 했고, 블로그 2001건에는 영향이 없다). 노드 id끼리, 그룹 id끼리는 겹치면 안 된다. 그룹이 같은 이름의 노드 id를 쓰는 것은 허용한다(블로그가 노드 하나를 같은 이름 그룹으로 감싸는 패턴이고, 엔진은 이때 edge 끝을 항상 노드로 해석한다). edge의 `from`/`to`는 존재하는 노드 또는 그룹을 가리키고, 그룹 `members`는 노드만 가리킬 수 있다(그 id의 노드가 없고 그룹만 있으면 거부). 그룹은 id와 비어 있지 않은 `members`가 필요하며 `pad`는 0 이상이다.
- id·kind·layer·tone·style·speed 값이 `constructor`, `__proto__` 같은 Object.prototype 이름이면 거부한다(엔진이 객체 키로 쓴다).
- 블록 전체의 노드·엣지·그룹·참여자·단계(노트 줄 포함)·레인·세그먼트·마커·눈금·열·타일 합에, 엔진이 label·sub를 여러 줄 `<text>`로 접는 줄 수(엔진과 같은 글자 폭 계산, `font` 배율 반영, lane 세그먼트는 2줄 상한)를 더해 400을 넘으면 거부한다. 상한 안에서 만들 수 있는 최악의 블록도 SVG 요소가 2500개 미만이고(`render.test.ts`가 측정), 렌더 뒤 요소가 4000개를 넘으면 한 번 더 거부한다.
- units에는 lane의 축은 쓰는 종류만 센다(category는 `cols`, linear는 `ticks`이며 두 축 어느 쪽이든 안 쓰는 쪽 배열은 세지 않는다). lane의 '없음' 텍스트(linear 축은 2줄로 셈)와 ticks가 없거나 빈 linear 축의 기본 눈금 2개도 들어간다.
- 문서 올리기 전 확인: `bash scripts/vm-check.sh 문서.md` — 마크다운 안의 도식 코드 블록(`svg` 포함)을 에디터와 같은 검증기·렌더러로 돌린다(실패 시 종료 코드 1).
- 블로그 spec 전수 확인: `bash scripts/vm-blog-specs.sh [study-hugo 경로]` (study-hugo를 읽기만 한다). 엔진이나 상한을 바꿀 때 돌린다. 바꾸기 전후 그림을 비교하려면 `VM_BLOG_DUMP=/tmp/before.json`처럼 파일을 지정해 두 번 돌리고 `cmp`나 `diff`로 본다(사례별 SVG가 JSON으로 저장된다).
- 렌더 뒤 SVG의 viewBox가 유한한 양수 크기이고 숫자 좌표 속성(x, y, width, height, d, points, transform 등)에 NaN·Infinity·undefined가 없는지 확인한다. caption·노드 id·label 같은 작성자 텍스트는 보지 않는다.

모바일: flow·seq·lane·svg의 svg는 `div.vm-scroll` 안에 들어간다. 화면 폭 600px 이하에서만 `min-width`가 viewBox 폭의 0.85배(`MIN_SCALE`, CSS 변수 `--vm-min-width`)로 걸려, 본문이 그보다 좁으면 줄이지 않고 도식 안에서 가로로 스크롤한다. 데스크톱은 아주 넓은 도식도 지금처럼 본문 폭에 맞춰 줄인다. caption은 스크롤 밖에 있다. `.vm-scroll`은 `tabindex="0"`, `role="group"`, `aria-label`(caption 앞 80자, 없으면 `flow diagram` 등)을 달고 있어 키보드로 Tab 진입 후 방향키로 가로 스크롤하며, `:focus-visible`일 때 윤곽선이 보인다. 화면 폭 조건은 `@media screen`이라 인쇄에는 걸리지 않고, 인쇄 시 `overflow: visible`이다.

렌더러는 분리된 요소에 그려 돌려주고, `Mermaid.ts`가 그 사이 본문이나 언어가 바뀌지 않았을 때만 DOM에 넣는다. 엔진의 `token`(애니메이션) 옵션은 무시한다. 에디터는 항상 정적으로 그린다.

## SVG 그림

```` ```svg ```` 블록(언어 드롭다운의 "SVG drawing")에는 SVG 원문을 그대로 넣는다. HTML에 쓰던 인라인 `<svg>`처럼 `xmlns`가 없어도 된다. 다만 XML로 읽으므로 태그는 모두 닫아야 하고, `&nbsp;` 같은 HTML 이름 엔터티는 쓸 수 없다.

```svg
<svg viewBox="0 0 200 60" role="img" aria-label="입력 상자">
  <rect x="0.5" y="0.5" width="90" height="40" rx="6" fill="var(--callout-blue)" stroke="var(--table-border)"/>
  <text x="45" y="25" text-anchor="middle" font-size="13" fill="currentColor">입력</text>
</svg>
```

그림은 왼쪽에 붙고, 본문 폭에 맞춰 줄며 viewBox 폭보다 커지지 않는다. `viewBox`가 없으면 숫자 `width`·`height`(px 허용)로 만들고, 둘 다 없으면 오류다. 루트의 `width`·`height`는 버린다.

문서를 읽는 모든 사람에게 보이는 그림이라 허용 목록에 있는 것만 새로 만들어 그린다. 그 밖의 것은 요소·속성 이름을 담은 오류가 된다.

- 요소: `svg`(루트만) `g` `defs` `marker` `title` `desc` `text` `tspan` `rect` `circle` `ellipse` `line` `path` `polyline` `polygon` `linearGradient` `radialGradient` `stop` `clipPath`. `script`, `style`, `foreignObject`, `image`, `a`, `use`, 애니메이션, `filter`, `mask`, `pattern` 등은 거부한다. 주석은 무시한다.
- 속성: 기하, 글자, 색·선, marker, gradient, `clip-path`, `id`, `role`, `aria-label`, `aria-hidden`. `xmlns`, `version`, `xml:space`, `class`, `data-*`는 버린다. `style`, `on*`, `href`, `overflow`와 루트의 `transform`은 거부한다.
- 색(`fill` `stroke` `stop-color` `color`): `none`, `currentColor`, `transparent`, 색 이름, `#hex`, `rgb()`/`hsl()`, 아래 토큰의 `var()`, `url(#id)`. `marker-*`와 `clip-path`는 `none`이나 `url(#id)`만. 다른 속성 값(`aria-label` 제외)에는 `url(`, `var(`, 역슬래시를 쓸 수 없다.
- `id`는 그릴 때마다 접두사가 붙어 한 문서의 여러 그림이 같은 이름을 써도 섞이지 않는다. 없는 id를 가리키거나, id가 겹치거나, 참조 대상의 종류가 다르면 오류다.
- 그리기 비용: 참조로 다시 그려지는 요소 수의 합이 4000을 넘으면 거부한다. marker 하나가 그려질 때마다 marker와 그 하위 요소를 세고(`marker-start`·`marker-end`는 도형마다 1번, `marker-mid`는 꼭짓점 수만큼, 조상에서 상속한 값 포함), `clip-path`를 쓸 때마다 `clipPath`의 요소 수를 더한다.
- `stroke-dasharray`는 `none`이나 0 이상 숫자(px 허용) 목록만 받고, 합이 1 이상이거나 전부 0이어야 한다. `pathLength`는 점선을 배율로 줄일 수 있어 쓸 수 없다.
- 상한: 원문 UTF-16 코드 단위 65,536개(JavaScript 문자열 길이, 바이트가 아니다), 요소 4000개, 중첩 32단, `marker`·`clipPath` 하나의 하위 요소 20개. marker 안이나 marker를 감싼 요소에는 `marker-*`를, `clipPath` 안에는 `clip-path`를 쓸 수 없다. `DOCTYPE`, `ENTITY`, 처리 명령(맨 앞 `<?xml ...?>`만 허용)도 거부한다.

도형(`rect` `circle` `ellipse` `line` `path` `polyline` `polygon`), `g`, `text` 바로 아래에 `<title>`을 두면 커서를 올렸을 때 설명 상자가 뜬다. 첫 줄이 굵은 제목이고 나머지 줄이 본문이다. 여러 요소를 한 상자로 묶으려면 `g`로 감싼다.

```
<g><title>제목&#10;본문</title><rect .../><text ...>...</text></g>
```

- 줄마다 앞뒤 공백을 없애고 빈 줄은 버린다. 남는 글이 없으면 설명이 없는 것이다. 600자를 넘으면 오류다. 겹치면 가장 안쪽 설명이 뜬다.
- 터치·펜은 눌러서 열고, 다시 누르거나 바깥을 누르면 닫는다. 키보드는 Tab으로 옮겨 다닌다. `Escape`와 가로 스크롤에도 닫힌다.
- `marker` `clipPath` `defs` gradient 안의 `title`과 루트 `title`(라벨)은 설명이 아니다. 포커스를 받는 설명이 하나라도 있으면 루트 `role`은 `group`이 된다. 설명이 있는 그림의 루트 `title`은 기본 글상자가 겹치지 않도록 빼고, 루트 `aria-label`이 비어 있을 때만 라벨로 옮긴다.
- `aria-hidden="true"`인 요소와 그 아래(루트 포함)의 설명은 마우스·터치로만 뜨고 `tabindex`·`aria-label`을 달지 않는다.
- 이 기능이 없는 이전 이미지에서도 그대로 그려지며, `title`은 브라우저 기본 글상자로 보인다.

색 토큰은 라이트·다크 값이 따로 있고 인쇄에는 라이트를 쓴다(`--c-*`는 두 테마가 같다). `--bg`는 Outline 배경을 따라 화면 폭 737px 이하의 다크 모드에서 `#000`이다.

`--text` `--text-soft` `--divider` `--bg` `--callout-gray` `--callout-blue` `--callout-green` `--callout-yellow` `--callout-red` `--table-header` `--table-border` `--c-gray` `--c-blue` `--c-red` `--c-orange` `--c-green` `--c-purple`

## 바꾼 곳

| 파일 | 내용 |
| --- | --- |
| `shared/editor/lib/vmDiagram.ts` | 언어 목록, 렌더러 레지스트리(서버는 등록하지 않아 no-op) |
| `shared/editor/lib/isCode.ts` | `isMermaid()`가 vm 언어에도 참 |
| `shared/editor/extensions/Mermaid.ts` | vm 언어면 레지스트리 렌더러 호출, 건너뛰기 키에 언어 포함, vm은 pele·LRU 캐시를 쓰지 않고 라이트박스도 열지 않음 |
| `shared/editor/lib/Lightbox.ts` | vm 블록은 라이트박스 대상에서 제외 |
| `shared/editor/lib/code.ts` | 7개 언어 등록(편집 중에는 JSON, `svg`는 XML 마크업 하이라이트), 최근 사용 언어에서 제외 |
| `shared/editor/components/Styles.ts` | Mermaid 숨김·편집 전환 CSS 셀렉터를 `diagramBlockSelector()` 한 곳에서 생성 |
| `app/editor/vm/` | 브라우저 전용: 레지스트리 등록(`index.ts`), 검증(`spec.ts`), 렌더(`render.ts`), SVG 블록(`svg.ts`, 설명 상자 `svgTip.ts`), 그림 공통 검사·스크롤(`drawing.ts`), 문서의 블록 찾기(`fences.ts`), 래퍼 CSS와 색 토큰(`vm-editor.css`), 엔진 사본(`vendor/`) |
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
- lane: 레인 높이를 왼쪽 이름·설명 블록 높이(`ceil(이름 줄 수×15 + 설명이 있으면 3+줄 수×12)`) 이상으로 맞춘다(원본은 막대 라벨 줄 수만 본다). 블로그 2001건 중 3건만 높이가 늘었다. 패턴이 어긋나면 스크립트가 `laneH`에서 멈춘다.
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

Actions의 `vm-image`를 수동 실행(입력: vm 번호 N)하면 `ghcr.io/idoyo7/outline-vm:1.14.1-vm.N`을 만든다. base 이미지를 먼저 `outline-vm-base`로 push하고 그 digest를 `BASE_IMAGE`에 고정해 앱 이미지를 빌드한다. 실행은 `refs/heads/vm/1.14.1`에서만 된다. 같은 SHA로 먼저 `verify` job(`yarn install --immutable`, `yarn lint`, `yarn tsc`, `shared/editor` 전체와 `app/editor/vm` 테스트)을 돌리고, 통과해야 `image` job이 시작된다. 태그는 `GITHUB_TOKEN`을 ghcr.io 토큰으로 교환(`/token`, 실패하면 중단)한 뒤 GHCR 레지스트리 API로 조회해(`.github/scripts/vm-tag-absent.sh`, 모의 서버 테스트는 `vm-tag-absent.test.sh`) '없음'(404 MANIFEST_UNKNOWN·NAME_UNKNOWN, 패키지가 아직 없는 첫 발행 포함)이 확실할 때만 발행하고, 이미 있거나 인증·네트워크 오류 등 판별이 안 되면 실패한다. push 직전에도 한 번 더 조회하고, push 직후에는 기대 digest를 먼저 job summary에 적고, 레지스트리의 태그 digest를 최대 5회(5·10·15·20초 간격) 다시 읽어 방금 올린 digest와 같은지 확인한다(다르거나 끝내 못 읽으면 실패). 조회 응답은 JSON으로 파싱해, 토큰은 최상위 문자열일 때만, 404는 `errors`의 모든 항목이 부재 코드일 때만 인정한다(잘린 본문·섞인 오류는 실패). 이 방식은 `outline-vm` 패키지에 쓰는 주체가 이 저장소의 Actions뿐이라는 전제에서 성립한다. 다른 경로(수동 push, 다른 저장소의 워크플로)에 패키지 쓰기 권한을 주지 않는다. package.json 버전, vm 렌더러 표식 문자열, `source`·`revision` 라벨(빌드한 SHA)을 검증한 뒤 push하고, digest·SHA·ENGINE_REF는 job summary에 나온다. 권한은 job별로 `verify`는 `contents: read`, `image`만 `packages: write`다.

CodeQL 대체 범위: 상류 CodeQL 워크플로를 지웠고 이 포크에는 정적 보안 분석이 없다. `verify` job은 린트·타입체크·에디터 테스트만 보며 CodeQL을 대신하지 않는다. 의존성은 상류 `yarn.lock` 그대로다. 서버 테스트(`test:server`)와 번들 크기 검사도 돌리지 않는다.

재조회가 끝내 실패해 job이 빨갛게 끝나도 태그는 이미 발행됐을 수 있다. 같은 vm 번호로 다시 돌리면 첫 부재 검사에서 멈추니, 다시 push하거나 태그를 덮어쓰지 않는다. 복구는 대조로 한다.

1. job summary의 기대 digest, 또는 push 단계 로그에서 `docker push`가 출력한 `digest: sha256:…` 줄을 확인한다.
2. 레지스트리에서 `docker buildx imagetools inspect ghcr.io/idoyo7/outline-vm:1.14.1-vm.N`으로 태그 digest를 읽는다.
3. 두 digest가 같고, 이미지의 `org.opencontainers.image.revision` 라벨이 실행한 SHA와 같으면 발행은 정상이다. 그대로 쓴다.
4. 다르면 그 태그는 쓰지 않고 원인을 확인한다(다른 경로의 덮어쓰기인지 단정하지 않는다). 배포에는 새 vm 번호로 다시 발행한 이미지를 쓴다.

## 롤백

이 포크 이미지를 상류 이미지로 되돌리면 vm 블록은 일반 JSON 코드 블록으로 남는다. 마크다운에는 언어 이름과 JSON(`svg` 블록은 SVG 원문)이 그대로 저장되어 코드로 남기 때문에 데이터 손실은 없다.
