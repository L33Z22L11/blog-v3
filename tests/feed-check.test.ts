/* eslint-disable test/no-import-node-test -- Use Node's built-in runner without adding a test framework. */
import type { Server } from 'node:http'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import http from 'node:http'
import net from 'node:net'
import test from 'node:test'
import { gzipSync } from 'node:zlib'
import {
	detectImageFormat,
	extractHtmlMeta,
	getLinkInfo,
	hasArchMismatch,
	inferArchs,
	isSuspiciousTitle,
	normalizeUrl,
	resolveFeedQuery,
	toCsv,
} from '../scripts/framework/utils'
import { getArchIcon } from '../shared/utils/icon'

async function listen(t: TestContext, server: Server): Promise<number> {
	const sockets = new Set<net.Socket>()
	server.on('connection', (socket) => {
		sockets.add(socket)
		socket.once('close', () => sockets.delete(socket))
	})
	t.after(async () => {
		for (const socket of sockets)
			socket.destroy()
		await new Promise<void>((done, reject) => server.close(err => err ? reject(err) : done()))
	})
	await new Promise<void>((done, reject) => {
		server.once('error', reject)
		server.listen(0, '127.0.0.1', () => {
			server.off('error', reject)
			done()
		})
	})
	return (server.address() as net.AddressInfo).port
}

test('resolveFeedQuery, normalizeUrl, and toCsv handle search priority and serialization', () => {
	const sample = [
		{ author: 'Alice', link: 'https://hongliu.icu', archs: ['Next.js', 'Vercel'] },
		{ author: 'Bob', link: 'https://bob.github.io/', archs: ['Hexo', 'GitHub Pages'] },
	]
	assert.equal(normalizeUrl('https://Example.COM/blog/'), 'https://example.com/blog')
	assert.equal(resolveFeedQuery('Next.js', sample).isDirectAddress, false)
	assert.equal(resolveFeedQuery('github.io', sample).isDirectAddress, false)
	assert.equal(resolveFeedQuery('hongliu.icu/', sample).matches[0]?.author, 'Alice')
	assert.deepEqual(resolveFeedQuery('http://hongliu.icu/', sample), {
		matches: [{ author: 'Alice', link: 'http://hongliu.icu/', archs: ['Next.js', 'Vercel'] }],
		isDirectAddress: true,
	})
	assert.deepEqual(resolveFeedQuery('example.com', sample), { matches: [{ link: 'https://example.com/' }], isDirectAddress: true })
	assert.equal(toCsv([
		{ name: 'A,"B"', code: -1, formula: '=CMD()', tags: ['+a', 'b'], headers: { server: '@nginx' } },
	], ['name', 'code', 'formula', 'tags', 'headers']), '"name","code","formula","tags","headers"\n"A,""B""","-1","\'=CMD()","\'+a; b","server=@nginx"')
})

test('inferArchs, hasArchMismatch, and HTML meta extraction cover new signals', () => {
	const cases = [
		[{ finalUrl: 'https://a.com/', headers: { 'x-vercel-id': 'hnd1::1', 'x-powered-by': 'Nuxt' } }, ['Nuxt', 'Vercel']],
		[{ finalUrl: 'https://a.com/', headers: { 'eo-log-uuid': '1' }, html: '<script src="/_astro/a.js"></script>' }, ['Astro', 'EdgeOne']],
		[{ finalUrl: 'https://a.github.io/', server: 'GitHub.com', generator: 'Hexo 7.0.0' }, ['Hexo', 'GitHub Pages']],
		[{
			finalUrl: 'https://skywt.cn/',
			server: 'Lego Server',
			headers: { 'x-nextjs-prerender': '1' },
			cname: ['skywt.cn.dogedns.com', 'cdn.tdnsstic1.cn'],
			ipCertDomains: ['*.cdn.myqcloud.com'],
		}, ['Next.js', '国内 CDN']],
		[{ finalUrl: 'https://example.com/', headers: { 'cf-ray': '123' }, html: '<astro-island data-astro-cid-abc123></astro-island>' }, ['Astro', 'Cloudflare']],
		[{ finalUrl: 'https://example.com/', cname: ['cdn.cdnhwc1.com'], html: '<div data-v-1a2b3c4d></div>' }, ['Vue', '国内 CDN']],
		[{ finalUrl: 'https://example.com/', html: '<div id="__nuxt" data-v-1a2b3c4d></div>' }, ['Nuxt']],
		[{ finalUrl: 'https://example.com/', headers: { 'x-pingback': 'https://example.com/action/xmlrpc' } }, ['Typecho']],
		[{ finalUrl: 'https://example.com/', headers: { 'x-pingback': 'https://example.com/xmlrpc.php' } }, ['WordPress']],
		[{ finalUrl: 'https://example.com/', headers: { 'x-powered-by': 'Express' }, generator: 'Ghost 6.73' }, ['Ghost']],
		[{ finalUrl: 'https://example.com/', server: 'ESA' }, ['国内 CDN']],
	] as const
	for (const [input, expected] of cases) {
		const inferred = inferArchs(input)
		assert.deepEqual(inferred, expected)
		for (const arch of inferred)
			assert.ok(getArchIcon(arch), `missing icon for ${arch}`)
	}

	assert.equal(hasArchMismatch(['NotionNext', 'Vercel'], ['Next.js', 'Vercel']), false)
	assert.equal(hasArchMismatch(['Nuxt', 'Vercel'], ['Vue', 'Vercel']), false)
	assert.equal(hasArchMismatch(['Ghost', 'Fly'], ['Ghost', 'Express', 'Fly']), false)
	assert.equal(hasArchMismatch(['EdgeOne'], ['国内 CDN']), false)
	assert.equal(hasArchMismatch(['Hexo', 'Netlify'], ['Hexo', '服务器']), false)
	assert.equal(hasArchMismatch(['Hexo', 'Vercel'], ['Astro', 'EdgeOne']), true)

	assert.deepEqual(
		extractHtmlMeta('<title> Hello &amp; &#39;Blog&#x27; </title><meta content="Hugo 0.140" name="generator">'),
		{ title: 'Hello & \'Blog\'', generator: 'Hugo 0.140', description: '', base: '', feed: '', icon: '' },
	)
	assert.deepEqual(
		extractHtmlMeta('<base href="/blog/"><meta property="og:description" content="Fallback &amp; Desc"><meta name="description" content="Primary Desc"><link rel="alternate" type="application/rss+xml; charset=utf-8" href="rss.xml?a=1&amp;b=2"><link rel="icon" href="data:image/png;base64,AAA"><link rel="shortcut icon" href="/favicon.ico">'),
		{ title: '', generator: '', description: 'Primary Desc', base: '/blog/', feed: 'rss.xml?a=1&b=2', icon: '/favicon.ico' },
	)
	assert.deepEqual(
		extractHtmlMeta('<meta property="og:description" content="OG Desc"><link rel="apple-touch-icon" href="/apple.png">'),
		{ title: '', generator: '', description: 'OG Desc', base: '', feed: '', icon: '/apple.png' },
	)
	assert.equal(isSuspiciousTitle('Just a moment...'), true)
	assert.equal(isSuspiciousTitle('网站未备案拦截'), true)
	assert.equal(isSuspiciousTitle('我的 EdgeOne 折腾笔记'), false)
	assert.equal(isSuspiciousTitle('个人博客备案记录'), false)
})

test('detectImageFormat recognizes common browser formats and rejects HTML/empty payloads', () => {
	assert.equal(detectImageFormat(Buffer.alloc(0)), null)
	assert.equal(detectImageFormat(Buffer.from('<html>not image</html>')), null)
	assert.equal(detectImageFormat(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])), 'png')
	assert.equal(detectImageFormat(Buffer.from([0xFF, 0xD8, 0xFF, 0xE0])), 'jpeg')
	assert.equal(detectImageFormat(Buffer.from('GIF89a')), 'gif')
	assert.equal(detectImageFormat(Buffer.from('RIFF\x00\x00\x00\x00WEBP')), 'webp')
	assert.equal(detectImageFormat(Buffer.from('\x00\x00\x00\x1Cftypavif\x00\x00\x00\x00avif')), 'avif')
	assert.equal(detectImageFormat(Buffer.from('\x00\x00\x00\x1Cftypmif1\x00\x00\x00\x00miafavif')), 'avif')
	assert.equal(detectImageFormat(Buffer.from([0x00, 0x00, 0x01, 0x00])), 'ico')
	assert.equal(detectImageFormat(Buffer.from('BM')), 'bmp')
	assert.equal(detectImageFormat(Buffer.from('\uFEFF<?xml version="1.0"?><!-- comment --><svg xmlns="http://www.w3.org/2000/svg"></svg>')), 'svg')
})

test('HEAD 403/405 fallback, User-Agent, and mid-redirect field reset', { timeout: 4000 }, async (t) => {
	const dead = net.createServer()
	const deadPort = await new Promise<number>(done => dead.listen(0, '127.0.0.1', () => {
		const p = (dead.address() as net.AddressInfo).port
		dead.close(() => done(p))
	}))

	let ua = ''
	let onGetClose: () => void = () => {}
	const closedOnGet = new Promise<void>((done) => {
		onGetClose = done
	})
	const port = await listen(t, http.createServer((req, res) => {
		ua = req.headers['user-agent'] ?? ''
		if (req.url === '/403' && req.method === 'HEAD') {
			res.writeHead(403).end()
			return
		}
		if (req.url === '/to-dead') {
			res.writeHead(302, { Location: `http://127.0.0.1:${deadPort}/down`, Server: 'hop1' }).end()
			return
		}
		if (req.url === '/loop') {
			res.writeHead(302, { Location: '/loop' }).end()
			return
		}
		res.once('close', () => onGetClose())
		res.writeHead(200, { Server: 'ok-srv' })
		res.flushHeaders()
	}))

	const ok = await getLinkInfo({ link: `http://127.0.0.1:${port}/403` }, { timeout: 1000 })
	assert.equal(ok.code, 200)
	assert.equal(ok.method, 'GET')
	await closedOnGet
	assert.match(ua, /BlogFeedCheck/)

	const loop = await getLinkInfo({ link: `http://127.0.0.1:${port}/loop` }, { maxRedirects: 2 })
	assert.ok(loop.error)

	const midFail = await getLinkInfo({ link: `http://127.0.0.1:${port}/to-dead` }, { timeout: 1000 })
	assert.ok(midFail.error)
	assert.equal(midFail.code, -1)
	assert.equal(midFail.server, '')
	assert.equal(midFail.finalUrl, `http://127.0.0.1:${deadPort}/down`)
})

test('inspectHtml reads gzipped head and disconnects at </head>; checkFeed isolates feed errors', { timeout: 4000 }, async (t) => {
	let onStreamClose: () => void = () => {}
	const streamClosed = new Promise<void>((done) => {
		onStreamClose = done
	})
	const port = await listen(t, http.createServer((req, res) => {
		if (req.url === '/gzip') {
			const gz = gzipSync('<html><head><title>Gz &amp; Site</title><meta name="generator" content="Hexo 7"></head></html>')
			res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'gzip' }).end(gz)
		}
		else if (req.url === '/atom.xml') {
			res.writeHead(200, { 'Content-Type': 'application/atom+xml' }).end()
		}
		else if (req.url === '/html-feed') {
			res.writeHead(200, { 'Content-Type': 'text/html' }).end()
		}
		else {
			res.once('close', () => onStreamClose())
			res.writeHead(200, { 'Content-Type': 'text/html' })
			res.write('<html><head><title>Stream</title></head>')
		}
	}))
	const origin = `http://127.0.0.1:${port}`

	const gz = await getLinkInfo({ link: `${origin}/gzip`, feed: `${origin}/atom.xml` }, { inspectHtml: true, checkFeed: true })
	assert.equal(gz.title, 'Gz & Site')
	assert.equal(gz.generator, 'Hexo 7')
	assert.equal(gz.feedCode, 200)
	assert.equal(gz.feedError, '')

	const streamed = await getLinkInfo({ link: `${origin}/`, feed: `${origin}/html-feed` }, { inspectHtml: true, checkFeed: true })
	assert.equal(streamed.error, '')
	assert.equal(streamed.title, 'Stream')
	await streamClosed
	assert.match(streamed.feedError, /HTML/)
})

test('checkAssets validates browser image rendering, Referer hotlink, CORP, nosniff, SVG MIME, and auto-discovery', { timeout: 5000 }, async (t) => {
	const pngHeader = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00])
	let faviconHits = 0
	const port = await listen(t, http.createServer((req, res) => {
		if (req.url === '/') {
			res.writeHead(200, { 'Content-Type': 'text/html' }).end(
				'<html><head><meta name="description" content="My Blog"><link rel="alternate" type="application/atom+xml" href="/feed.xml"><link rel="icon" href="/favicon.png"></head></html>',
			)
		}
		else if (req.url === '/with-base') {
			res.writeHead(200, { 'Content-Type': 'text/html' }).end(
				'<html><head><base href="/blog/"><link rel="alternate" type="application/atom+xml" href="feed.xml"><link rel="icon" href="icon.png"></head></html>',
			)
		}
		else if (req.url === '/feed.xml' || req.url === '/blog/feed.xml') {
			res.writeHead(200, { 'Content-Type': 'application/atom+xml' }).end('<feed/>')
		}
		else if (req.url === '/favicon.png' || req.url === '/blog/icon.png') {
			faviconHits++
			res.writeHead(200, { 'Content-Type': 'image/png' }).end(pngHeader)
		}
		else if (req.url === '/hotlink.png') {
			if (req.headers.referer)
				res.writeHead(403, { 'Content-Type': 'text/plain' }).end('Forbidden')
			else
				res.writeHead(200, { 'Content-Type': 'image/png' }).end(pngHeader)
		}
		else if (req.url === '/corp.png') {
			res.writeHead(200, { 'Content-Type': 'image/png', 'Cross-Origin-Resource-Policy': 'same-origin' }).end(pngHeader)
		}
		else if (req.url === '/nosniff.png') {
			res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' }).end(pngHeader)
		}
		else if (req.url === '/bad.svg') {
			res.writeHead(200, { 'Content-Type': 'text/plain' }).end('<svg xmlns="http://www.w3.org/2000/svg"></svg>')
		}
		else if (req.url === '/good.svg') {
			res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Content-Encoding': 'gzip' })
				.end(gzipSync('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))
		}
		else if (req.url === '/html-img') {
			res.writeHead(200, { 'Content-Type': 'text/html' }).end('<html>not an image</html>')
		}
		else if (req.url === '/empty.png') {
			res.writeHead(200, { 'Content-Type': 'image/png' }).end()
		}
		else {
			res.writeHead(404).end()
		}
	}))
	const origin = `http://127.0.0.1:${port}`

	const auto = await getLinkInfo(
		{ link: `${origin}/`, avatar: `${origin}/favicon.png` },
		{ inspectHtml: true, checkFeed: true, checkAssets: true, imageReferer: 'https://blog.zhilu.site/' },
	)
	assert.equal(auto.description, 'My Blog')
	assert.equal(auto.discoveredFeed, `${origin}/feed.xml`)
	assert.equal(auto.discoveredIcon, `${origin}/favicon.png`)
	assert.equal(auto.feedCode, 200)
	assert.equal(auto.feedError, '')
	assert.equal(auto.iconCode, 200)
	assert.equal(auto.iconError, '')
	assert.equal(auto.avatarCode, 200)
	assert.equal(auto.avatarError, '')
	assert.equal(faviconHits, 1)

	const withBase = await getLinkInfo(
		{ link: `${origin}/with-base` },
		{ inspectHtml: true, checkFeed: true, checkAssets: true, imageReferer: 'https://blog.zhilu.site/' },
	)
	assert.equal(withBase.discoveredFeed, `${origin}/blog/feed.xml`)
	assert.equal(withBase.discoveredIcon, `${origin}/blog/icon.png`)
	assert.equal(withBase.feedCode, 200)
	assert.equal(withBase.iconCode, 200)
	assert.equal(withBase.iconError, '')

	const hotlinkCorp = await getLinkInfo(
		{ link: `${origin}/`, icon: `${origin}/hotlink.png`, avatar: `${origin}/corp.png` },
		{ checkAssets: true, imageReferer: 'http://blog.zhilu.site/' },
	)
	assert.equal(hotlinkCorp.iconCode, 403)
	assert.match(hotlinkCorp.iconError, /防盗链/)
	assert.match(hotlinkCorp.avatarError, /CORP/)

	const nosniffEmpty = await getLinkInfo(
		{ link: `${origin}/`, icon: `${origin}/nosniff.png`, avatar: `${origin}/empty.png` },
		{ checkAssets: true, imageReferer: 'https://blog.zhilu.site/' },
	)
	assert.equal(nosniffEmpty.iconCode, 200)
	assert.equal(nosniffEmpty.iconError, '')
	assert.match(nosniffEmpty.avatarError, /空/)

	const svgPair = await getLinkInfo(
		{ link: `${origin}/`, icon: `${origin}/bad.svg`, avatar: `${origin}/good.svg` },
		{ checkAssets: true, imageReferer: 'https://blog.zhilu.site/' },
	)
	assert.match(svgPair.iconError, /image\/svg\+xml/)
	assert.equal(svgPair.avatarCode, 200)
	assert.equal(svgPair.avatarError, '')

	const htmlImg = await getLinkInfo(
		{ link: `${origin}/`, icon: `${origin}/html-img` },
		{ checkAssets: true, imageReferer: 'https://blog.zhilu.site/' },
	)
	assert.match(htmlImg.iconError, /HTML/)
})
