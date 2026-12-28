// Screenshot gallery switcher
const big = document.getElementById('galleryBig')
document.querySelectorAll('.thumb').forEach((b) => {
  b.addEventListener('click', () => {
    document.querySelectorAll('.thumb').forEach((x) => x.classList.remove('active'))
    b.classList.add('active')
    if (big && b.dataset.src) {
      big.src = b.dataset.src
      big.alt = b.dataset.alt || ''
    }
  })
})

// Feedback form (stored in the site's private inbox collection)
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
