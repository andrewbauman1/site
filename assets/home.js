// Homepage: the note in the speech bubble, photos and story rings.
const $ = (selector, from = document) => from.querySelector(selector)
const stillness = matchMedia('(prefers-reduced-motion: reduce)')

// ---------- Field note bubble ----------
// It tucks away by the logo and stays there; a newer note then only adds a marker.
const says = $('.says')
const bubble = $('.bubble', says)
const mini = $('.mini', says)
const less = $('.bubble-less', says)
$('.bubble-tools', says).hidden = false

const skin = $('.skin', says)
const tail = $('.tail', says)
const small = matchMedia('(max-width: 768px)') // where the open bubble hangs below the logo

// One blank bubble changes from one size to the other, holding on to the tail,
// and the words come in once there is room.
async function reshape(from, to, opening) {
  says.classList.add('morphing')
  const home = skin.offsetParent.getBoundingClientRect()
  const box = ({ x, y, width, height }) => ({ left: `${x - home.x}px`, top: `${y - home.y}px`, width: `${width}px`, height: `${height}px` })
  const end = to.getBoundingClientRect()
  const frames = [
    { ...box(from), borderRadius: getComputedStyle(opening ? mini : bubble).borderRadius },
    { ...box(end), borderRadius: getComputedStyle(to).borderRadius },
  ]
  const timing = { duration: 420, easing: 'cubic-bezier(.3, 1.15, .4, 1)' }
  if (small.matches) {
    // Swing around the tip first, then spread out (or the other way around).
    const open = opening ? end : from
    const tip = tail.offsetLeft + home.x
    frames.splice(1, 0, { ...box({ x: tip - 12, y: open.y, width: 120, height: 56 }), borderRadius: '1.1rem', offset: opening ? 0.45 : 0.55 })
    Object.assign(timing, { duration: 480, easing: 'linear' })
    frames[0].easing = 'cubic-bezier(.4, 0, .7, 1)'
    frames[1].easing = 'cubic-bezier(.2, .9, .4, 1)'
    const swing = [{ rotate: '0deg' }, { rotate: '90deg', offset: 0.45, easing: 'linear' }, { rotate: '90deg' }]
    const back = [{ rotate: '90deg' }, { rotate: '90deg', offset: 0.55 }, { rotate: '0deg' }]
    tail.animate(opening ? swing : back, timing)
  }
  for (const words of to.children) words.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, delay: small.matches ? 330 : 200, fill: 'backwards' })
  await skin.animate(frames, timing).finished
  says.classList.remove('morphing')
}

async function setNote(state, from, to, focused) {
  if (says.classList.contains('morphing')) return
  says.classList.add('settled')
  const change = () => {
    says.dataset.state = state
    delete says.dataset.new
    focused.focus({ preventScroll: true })
  }
  if (stillness.matches) return change()
  await Promise.all([...from.children].map(words => words.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 80, fill: 'forwards' }).finished))
  const start = from.getBoundingClientRect()
  const heading = $('h1')
  const before = heading.getBoundingClientRect().top
  change()
  for (const words of from.children) for (const animation of words.getAnimations()) animation.cancel()
  // On phones the page moves up or down with the bubble, so let it glide.
  const moved = before - heading.getBoundingClientRect().top
  if (moved) for (const element of document.querySelectorAll('.logo-container ~ *, header ~ *')) {
    if (getComputedStyle(element).position === 'fixed') continue
    element.animate([{ transform: `translateY(${moved}px)` }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.4, 0, .2, 1)' })
  }
  reshape(start, to, state === 'full')
}
// On arrival the typing dots grow into the note the same way.
bubble.addEventListener('animationstart', event => {
  if (event.target === bubble && !stillness.matches) reshape($('.dots', says).getBoundingClientRect(), bubble, true)
})
less.addEventListener('click', () => {
  try { localStorage.noteTucked = says.dataset.note } catch {}
  setNote('mini', bubble, mini, mini)
})
mini.addEventListener('click', () => {
  try { delete localStorage.noteTucked } catch {}
  setNote('full', mini, bubble, less)
})

// ---------- Photos ----------
const tiles = [...document.querySelectorAll('.tile')]
const albums = $('.albums')
const viewer = $('.viewer')
const wall = $('.wall')
const phone = matchMedia('(max-width: 768px)')

// Six highlights, or three on phones. A photo left alone on the last row stays hidden.
function showHighlights() {
  const limit = phone.matches ? 3 : 6
  tiles.forEach((tile, i) => { tile.hidden = i >= limit })
  if (phone.matches) return
  const [last, before] = [tiles[limit - 1], tiles[limit - 2]]
  if (last && last.offsetTop > before.offsetTop) last.hidden = true
}
let wallWidth = 0
new ResizeObserver(([{ contentRect: { width } }]) => {
  if (width === wallWidth || wall.hasAttribute('data-album')) return
  wallWidth = width
  showHighlights()
}).observe(wall)

albums.hidden = false
albums.addEventListener('click', event => {
  const chosen = event.target.closest('button')
  if (!chosen) return
  const { album } = chosen.dataset
  for (const button of albums.children) button.setAttribute('aria-pressed', button === chosen)
  wall.toggleAttribute('data-album', album)
  if (album) tiles.forEach(tile => { tile.hidden = !tile.dataset.albums.split('|').includes(album) })
  else showHighlights()
  wall.scrollLeft = 0
  if (stillness.matches) return
  tiles.filter(tile => !tile.hidden).forEach((tile, i) => tile.animate(
    [{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: i * 35, easing: 'ease-out', fill: 'backwards' }))
})

function make(tag, props, ...children) {
  const element = Object.assign(document.createElement(tag), props)
  element.append(...children)
  return element
}

let shown = [] // the tiles this viewing pages through
let at = 0
const strip = make('div', { className: 'viewer-strip', tabIndex: -1 })
const count = make('span', { className: 'viewer-count' })
const viewerButton = (name, label, text, onclick) => {
  const button = make('button', { type: 'button', className: `viewer-${name}`, onclick }, text)
  button.setAttribute('aria-label', label)
  return button
}
const previous = viewerButton('previous', viewer.dataset.previous, '←', () => page(-1))
const next = viewerButton('next', viewer.dataset.next, '→', () => page(1))
viewer.append(viewerButton('close', viewer.dataset.close, '✕', () => closeViewer()), previous, next, count, strip)

// Full-size pictures load for the photo on screen and its neighbors.
function settle(index) {
  at = index
  count.textContent = `${at + 1}/${shown.length}`
  // Don't leave the keyboard on an arrow that is about to go away.
  if (document.activeElement === (at ? next : previous) && (at === 0 || at === shown.length - 1)) strip.focus()
  previous.disabled = at === 0
  next.disabled = at === shown.length - 1
  for (const i of [at, at + 1, at - 1]) {
    const picture = strip.children[i]?.querySelector('img')
    if (picture && !picture.src) picture.src = picture.dataset.src
  }
  strip.children[at].querySelector('open-heart').getCount?.()
}
function page(step) {
  const to = Math.min(shown.length - 1, Math.max(0, at + step))
  strip.scrollTo({ left: to * strip.clientWidth, behavior: stillness.matches ? 'instant' : 'smooth' })
}
strip.addEventListener('scroll', () => {
  const index = Math.round(strip.scrollLeft / strip.clientWidth)
  if (viewer.open && index !== at && shown[index]) settle(index)
}, { passive: true })

// The photo grows out of its thumbnail and shrinks back into it.
function morph(from, to, change) {
  if (stillness.matches || !document.startViewTransition) return change()
  from.style.viewTransitionName = 'photo'
  document.startViewTransition(() => {
    from.style.viewTransitionName = ''
    change()
    to().style.viewTransitionName = 'photo'
  }).finished.finally(() => { to().style.viewTransitionName = '' })
}

function openViewer(tile) {
  shown = tiles.filter(other => !other.hidden)
  const index = shown.indexOf(tile)
  strip.replaceChildren(...shown.map(({ dataset, style, children: [thumb] }) => {
    const picture = make('img', { alt: thumb.alt })
    picture.dataset.src = dataset.full
    picture.style.backgroundImage = `url("${thumb.src}")`
    const heart = document.createElement('open-heart')
    heart.className = 'text-open-heart'
    heart.setAttribute('href', `https://openheart.andrewbauman001.workers.dev/?id=photo-P${dataset.id}`)
    heart.setAttribute('emoji', '❤️')
    heart.setAttribute('aria-label', viewer.dataset.like)
    heart.append(make('span', { className: 'on' }, '♥ '), make('span', { className: 'off' }, '♡ '))
    const place = dataset.place && !dataset.caption.includes('📍') ? `${dataset.place} · ` : ''
    const figure = make('figure', {}, picture, make('figcaption', {}, dataset.caption, make('small', {}, `${place}${dataset.date} · `, heart)))
    figure.style.setProperty('--r', style.getPropertyValue('--r'))
    return figure
  }))
  morph(tile.firstElementChild, () => strip.children[at].querySelector('img'), () => {
    viewer.showModal()
    document.documentElement.style.overflow = 'hidden'
    strip.scrollTo({ left: index * strip.clientWidth, behavior: 'instant' })
    settle(index)
    strip.focus()
  })
}
function closeViewer() {
  const tile = shown[at]
  tile.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
  morph(strip.children[at].querySelector('img'), () => tile.firstElementChild, () => {
    viewer.close()
    document.documentElement.style.overflow = ''
    tile.focus({ preventScroll: true })
  })
}
for (const tile of tiles) {
  tile.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return // let it open in a new tab
    event.preventDefault()
    openViewer(tile)
  })
}
viewer.addEventListener('cancel', event => { event.preventDefault(); closeViewer() })
viewer.addEventListener('keydown', event => {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
  if (step) { event.preventDefault(); page(step) }
})
strip.addEventListener('click', event => { if (!event.target.closest('img, figcaption')) closeViewer() })
addEventListener('resize', () => { if (viewer.open) strip.scrollTo({ left: at * strip.clientWidth, behavior: 'instant' }) })

// ---------- Stories ----------
// "24h" is counted when the site is built, so drop what has expired since.
for (const item of document.querySelectorAll('[data-expires]')) {
  const count = item.dataset.expires.split(' ').filter(time => time * 1000 > Date.now()).length
  $('.story-count', item).textContent = count
  if (!count) item.remove()
}

// Pointing at a ring flicks through a few of its pictures.
if (matchMedia('(hover: hover)').matches && !stillness.matches) {
  for (const ring of document.querySelectorAll('.ring')) {
    const pictures = $('.open', ring).dataset.peek.split(' ').filter(Boolean)
    if (!pictures.length) continue
    let timer
    ring.addEventListener('pointerenter', () => {
      let i = 0
      const next = async () => {
        const picture = new Image(200, 200)
        picture.alt = ''
        picture.src = i % (pictures.length + 1) === pictures.length ? $('img', ring).src : pictures[i % (pictures.length + 1)]
        i++
        await picture.decode().catch(() => {})
        if (!ring.matches(':hover')) return
        picture.className = 'peek'
        ring.querySelectorAll('.peek').forEach((old, n, all) => { if (n < all.length - 1) old.remove() })
        const button = $('.open, open-stories', ring)
        button.before(picture)
        timer = setTimeout(next, 750)
      }
      timer = setTimeout(next, 180)
    })
    ring.addEventListener('pointerleave', () => {
      clearTimeout(timer)
      ring.querySelectorAll('.peek').forEach(picture => picture.remove())
    })
  }
}

// Some stories are streamed (.m3u8), which most browsers can't play unaided.
// hls.js takes over the <video> elements that open-stories creates.
let hlsReady
function loadHls() {
  return hlsReady ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://cdn.jsdelivr.net/npm/hls.js@1'
    script.onload = resolve
    script.onerror = reject
    document.head.append(script)
  }).then(() => {
    if (!window.Hls.isSupported()) return
    const { get, set } = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src')
    const createElement = document.createElement
    document.createElement = function (name, options) {
      const element = createElement.call(document, name, options)
      if (String(name).toLowerCase() !== 'video') return element
      Object.defineProperty(element, 'src', {
        configurable: true,
        get() { return get.call(this) },
        set(url) {
          if (!String(url).includes('.m3u8')) return set.call(this, url)
          const hls = new window.Hls()
          hls.loadSource(url)
          hls.attachMedia(this)
        },
      })
      return element
    }
  })
}

async function openStories(button) {
  const ring = button.parentElement
  if (ring.classList.contains('busy')) return
  ring.classList.add('busy')
  try {
    if ('hls' in button.dataset) await loadHls().catch(console.warn)
    await import('https://unpkg.com/open-stories-element@0.0.31/dist/index.js')
    // open-stories reads its attributes as it is created, so it has to arrive as finished markup.
    const viewer = document.createElement('template')
    viewer.innerHTML = '<open-stories show-metadata></open-stories>'
    const element = viewer.content.firstElementChild
    element.setAttribute('src', button.dataset.src)
    element.toggleAttribute('is-highlight', 'highlight' in button.dataset)
    element.textContent = button.getAttribute('aria-label')
    ring.insertAdjacentHTML('beforeend', element.outerHTML)
    const stories = ring.lastElementChild
    for (let i = 0; i < 100 && !stories.items?.length; i++) await new Promise(resolve => setTimeout(resolve, 50))
    if (!stories.items?.length) return stories.remove()
    const trigger = $('[part~=button]', stories.shadowRoot)
    button.remove()
    trigger.focus()
    trigger.click()
  } catch (error) {
    console.warn(error)
  } finally {
    ring.classList.remove('busy')
  }
}
for (const button of document.querySelectorAll('.open')) button.addEventListener('click', () => openStories(button))
