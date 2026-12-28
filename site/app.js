// Screenshot gallery
const big = document.getElementById('galleryBig')
const bigWrap = document.querySelector('.gal-main')
const bigLabel = document.getElementById('galleryLabel')
const bigIndex = document.getElementById('galleryIndex')
const thumbs = Array.from(document.querySelectorAll('.thumb'))

thumbs.forEach((btn) => {
  btn.addEventListener('click', () => {
    if (btn.classList.contains('is-active')) return
    thumbs.forEach((t) => {
      t.classList.remove('is-active')
      t.setAttribute('aria-selected', 'false')
    })
    btn.classList.add('is-active')
    btn.setAttribute('aria-selected', 'true')
    if (!big || !btn.dataset.src) return
    if (bigWrap) bigWrap.classList.add('is-swapping')
    const swap = () => {
      big.src = btn.dataset.src
      big.alt = btn.dataset.label || ''
      if (bigLabel) bigLabel.textContent = btn.dataset.label || ''
      if (bigIndex) bigIndex.textContent = btn.dataset.index || ''
      if (bigWrap) bigWrap.classList.remove('is-swapping')
    }
    const img = new Image()
    img.onload = swap
    img.onerror = swap
    img.src = btn.dataset.src
    setTimeout(swap, 400)
  })
  // keyboard arrows between tabs
  btn.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const i = thumbs.indexOf(btn)
    const next = thumbs[(i + (e.key === 'ArrowRight' ? 1 : thumbs.length - 1)) % thumbs.length]
    next.focus()
    next.click()
  })
})

// Reveal on scroll
const reveals = document.querySelectorAll('.reveal')
if ('IntersectionObserver' in window && reveals.length) {
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (en.isIntersecting) {
        en.target.classList.add('is-in')
        io.unobserve(en.target)
      }
    }
  }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' })
  reveals.forEach((el) => io.observe(el))
} else {
  reveals.forEach((el) => el.classList.add('is-in'))
}

// Feedback form → site private inbox
const form = document.getElementById('feedbackForm')
const msg = document.getElementById('feedbackMsg')
if (form) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(form))
    const button = form.querySelector('button[type="submit"]')
    if (button) button.disabled = true
    try {
      if (window.freepi && window.freepi.db) {
        await window.freepi.db.collection('feedback').add(data)
        form.hidden = true
        if (msg) msg.hidden = false
      } else {
        if (button) button.disabled = false
        alert('Form service is unavailable right now — please open an issue on GitHub instead.')
      }
    } catch (err) {
      if (button) button.disabled = false
      alert('Could not send feedback: ' + (err && err.message ? err.message : err))
    }
  })
}
