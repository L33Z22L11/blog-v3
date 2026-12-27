<script setup lang="ts">
const props = defineProps<{
	code: string
	caption?: string
	meta?: string
}>()

const container = useTemplateRef('mermaid')
const dialog = useTemplateRef('dialog')
const expanded = ref(false)
const rotation = ref(0)
const title = computed(() => props.caption || props.meta || 'Mermaid 图表')

async function expand() {
	rotation.value = 0
	expanded.value = true
	await nextTick()
	dialog.value?.showModal()
}

const id = useId()
const isVisible = useElementVisibility(container, { rootMargin: '50%' })
const shouldRender = ref(false)
whenever(isVisible, () => shouldRender.value = true, { once: true })

const diagram = computedAsync(async () => {
	// 异步依赖需在 await 之前读取
	const { code } = props
	if (import.meta.server || !shouldRender.value)
		return

	try {
		const { renderAsync } = await import('pele/lazy')
		// 等待组件挂载与字体就绪，确保 canvasMeasurer 获取到真实字体宽度
		await Promise.all([nextTick(), document.fonts.ready])

		const fontFamily = container.value ? getComputedStyle(container.value).fontFamily : undefined
		const { svg, width, height } = await renderAsync(code, {
			idPrefix: id,
			fontFamily,
			responsive: false,
		})
		return { svg, width, height }
	}
	catch (error) {
		return { error: error instanceof Error ? error.message : String(error) }
	}
})

// 旋转时交换布局宽高，避免重建 SVG 节点。
const chartStyle = computed(() => {
	if (!diagram.value?.svg)
		return
	const { width, height } = diagram.value
	const sideways = rotation.value % 180 !== 0
	return {
		'width': `${sideways ? height : width}px`,
		'height': `${sideways ? width : height}px`,
		'--rotation': `${rotation.value}deg`,
	}
})
</script>

<template>
<figure ref="mermaid" class="mermaid-diagram">
	<template v-if="diagram?.svg">
		<!-- 保留预览尺寸和键盘焦点，SVG 只在一处渲染，避免重复 id。 -->
		<button
			type="button"
			class="mermaid-content preview"
			:style="{ width: `${diagram.width}px`, aspectRatio: `${diagram.width} / ${diagram.height}` }"
			aria-haspopup="dialog"
			:aria-label="`放大 ${title}`"
			@click="expand"
		>
			<span v-if="!expanded" inert v-html="diagram.svg" />
		</button>

		<dialog
			v-if="expanded"
			ref="dialog"
			class="mermaid-modal"
			:aria-label="title"
			@click.self="dialog?.close()"
			@close="expanded = false"
		>
			<Tab :tabs="['图表', '源代码']">
				<template #prefix="{ activeTab }">
					<button
						v-if="activeTab === 1"
						type="button"
						class="rotate"
						aria-label="顺时针旋转图表"
						title="顺时针旋转 90°"
						@click="rotation = (rotation + 90) % 360"
					>
						<Icon name="tabler:rotate-clockwise" />
					</button>
				</template>
				<template #suffix>
					<button type="button" class="close" aria-label="关闭图表" @click="dialog?.close()">
						<Icon name="tabler:x" />
					</button>
				</template>
				<template #tab1>
					<div class="mermaid-content chart" :style="chartStyle" v-html="diagram.svg" />
				</template>
				<template #tab2>
					<ProsePre :code language="mermaid" meta="expand" />
				</template>
			</Tab>
		</dialog>
	</template>
	<template v-else-if="diagram?.error">
		<details class="mermaid-error">
			<summary>图表渲染失败，查看错误详情</summary>
			<pre>{{ diagram.error }}</pre>
		</details>
		<ProsePre :code language="mermaid" meta="wrap" />
	</template>
	<figcaption v-if="caption || meta">
		{{ caption || meta }}
	</figcaption>
</figure>
</template>

<style scoped>
.mermaid-diagram {
	margin: 0.5em 0;
}

.mermaid-diagram > figcaption {
	margin-top: 0.5em;
	font-size: 0.8em;
	text-align: center;
	color: var(--c-text-2);
}

.mermaid-content {
	--pele-bg: var(--c-bg-1);
	--pele-fg: var(--c-text-1);
	--pele-muted: var(--c-text-2);
	--pele-line: var(--c-text-2);
	--pele-surface: var(--c-bg-2);
	--pele-surface-alt: var(--c-bg-3);
	--pele-border: var(--c-text-3);
	--pele-accent: var(--c-primary);
	--pele-critical: var(--c-error);
	--pele-fg-on-light: hsl(var(--hue-theme) 0% 20%);
	--pele-fg-on-dark: hsl(var(--hue-theme) 0% 90%);
	--pele-font: var(--font-basic);
	--pele-font-mono: var(--font-monospace);
	--pele-radius: 4px;

	margin-inline: auto;
	line-height: 1.4;

	&.preview {
		display: block;
		max-width: 100%;
		cursor: zoom-in;
		user-select: none;
	}

	&.chart {
		--pele-bg: var(--c-bg);

		display: grid;
		grid-template: max-content / max-content;
		place-content: center;
		overflow: clip;
		padding: 1rem;
		box-sizing: content-box;

		:deep(svg) {
			transform: rotate(var(--rotation));
		}
	}

	:deep(svg) {
		display: block;
		height: auto;
		max-width: none;
	}

	&.preview :deep(svg) {
		max-width: 100%;
	}
}

:global(html:has(.mermaid-modal[open])) {
	overflow: hidden;
}

.mermaid-modal {
	overflow: clip;
	inset: 0;
	width: fit-content;
	height: fit-content;
	min-width: min(24rem, 90vw);
	max-width: 90vw;
	max-height: 90dvh;
	margin: auto;
	border: 1px solid var(--c-border);
	border-radius: 0.5rem;
	box-shadow: var(--box-shadow-2), var(--box-shadow-3);
	background-color: var(--c-bg);
	color: inherit;

	&::backdrop {
		background-color: #0003;
		backdrop-filter: blur(4px);
	}

	@media (prefers-reduced-motion: no-preference) {
		animation: float-in var(--motion-duration) var(--motion-easing);
	}

	.close,
	.rotate {
		display: flex;
		align-items: center;
		justify-content: center;
		position: absolute;
		inset: 0.5rem 0.5rem auto auto;
		width: 2rem;
		height: 2rem;
		border-radius: 0.4em;
		color: var(--c-text-3);
		cursor: pointer;

		&:hover,
		&:focus-visible {
			background-color: var(--c-bg-soft);
			color: var(--c-primary);
		}
	}

	.rotate {
		inset-inline: 0.5rem auto;
	}

	:deep(.tabs) {
		align-items: center;
		width: auto;
		height: 3rem;
		padding-inline: 3rem;

		> button {
			margin-bottom: 0;
		}
	}

	:deep(.tab-content) {
		overflow: auto;
		max-height: calc(90dvh - 3rem - 2px);
		margin: 0;
		overscroll-behavior: contain;
		scrollbar-width: thin;
	}

	:deep(.z-codeblock) {
		margin: 0;
		border-radius: 0;
	}
}

.mermaid-error {
	font-size: 0.85em;
	color: var(--c-text-2);

	summary {
		color: var(--c-error);
		cursor: pointer;
	}

	pre {
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
}
</style>
