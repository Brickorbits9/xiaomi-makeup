// #ifdef H5
// uni-app renders native buttons as custom elements in its browser preview.
// Restore keyboard semantics across the same shared pages without touching native behavior.
export function installH5Accessibility() {
  const update = () => {
    document.querySelectorAll<HTMLElement>('uni-button').forEach((button) => {
      // Preserve explicit radio/tab/checkbox semantics on the unified login form.
      if (!button.hasAttribute('role')) button.setAttribute('role', 'button')
      const disabled = button.hasAttribute('disabled') || button.classList.contains('uni-button-disabled')
      button.setAttribute('tabindex', disabled || button.getAttribute('role') === 'radio' && button.getAttribute('aria-checked') !== 'true' ? '-1' : '0')
      button.setAttribute('aria-disabled', String(disabled))
    })
    document.querySelectorAll<HTMLElement>('.comparison-sheet, .sheet').forEach((sheet) => {
      sheet.setAttribute('role', 'dialog')
      sheet.setAttribute('aria-modal', 'true')
      if (!sheet.hasAttribute('aria-label')) sheet.setAttribute('aria-label', sheet.querySelector('.sheet__head, .comparison-heading')?.textContent?.trim() || '编辑内容')
    })
    document.querySelectorAll<HTMLElement>('uni-input, uni-textarea').forEach((wrapper) => {
      const control = wrapper.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')
      if (!control) return
      const prior = wrapper.previousElementSibling
      const label = wrapper.getAttribute('aria-label') || (prior?.matches('.field-label, .field-title') ? prior.textContent?.trim() : '') || control.getAttribute('placeholder')
      if (label) control.setAttribute('aria-label', label)
      for (const attribute of ['inputmode', 'autocomplete', 'autocapitalize', 'autocorrect']) {
        const value = wrapper.getAttribute(attribute)
        if (value) control.setAttribute(attribute, value)
      }
      if (wrapper.getAttribute('inputmode') === 'email' && control instanceof HTMLInputElement) control.type = 'email'
      if (wrapper.id) {
        control.id = `${wrapper.id}-control`
        document.querySelectorAll<HTMLLabelElement>(`label[for="${wrapper.id}"]`).forEach((item) => { item.htmlFor = control.id })
      }
    })
    document.querySelectorAll<HTMLElement>('uni-picker').forEach((picker) => {
      picker.setAttribute('tabindex', picker.hasAttribute('disabled') ? '-1' : '0')
      picker.setAttribute('role', 'button')
      if (!picker.hasAttribute('aria-label') || picker.dataset.generatedLabel) {
        const value = Array.from(picker.children).filter((item) => !item.classList.contains('uni-picker-container')).map((item) => item.textContent?.trim()).join(' ')
        picker.setAttribute('aria-label', `${picker.previousElementSibling?.textContent?.trim() || '选择'}：${value}`)
        picker.dataset.generatedLabel = 'true'
      }
    })
  }
  const observer = new MutationObserver(update)
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'class', 'aria-checked'] })
  update()
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || !(event.target instanceof HTMLElement)) return
    // Personal profile owns its focus management and keyboard activation.
    if (event.target.closest('.personal-profile-sheet')) return
    const sheets = Array.from(document.querySelectorAll<HTMLElement>('.comparison-sheet, .sheet')).filter((item) => item.getClientRects().length)
    const sheet = sheets.at(-1)
    if (sheet && event.key === 'Escape') {
      event.preventDefault()
      sheet.querySelector<HTMLElement>('.sheet__head uni-button, .comparison-heading uni-button')?.click()
      return
    }
    if (sheet && event.key === 'Tab') {
      const controls = Array.from(sheet.querySelectorAll<HTMLElement>('[tabindex="0"], input:not([disabled]), textarea:not([disabled])')).filter((item) => item.getClientRects().length)
      const first = controls[0], last = controls.at(-1)
      if (first && last && (!sheet.contains(document.activeElement) || event.shiftKey && document.activeElement === first || !event.shiftKey && document.activeElement === last)) {
        event.preventDefault(); (event.shiftKey ? last : first).focus()
      }
    }
    const button = event.target.closest<HTMLElement>('uni-button, uni-picker')
    if (button && ['Enter', ' '].includes(event.key) && !button.hasAttribute('disabled') && !button.classList.contains('uni-button-disabled')) {
      event.preventDefault(); event.stopImmediatePropagation()
      if (!event.repeat) button.click()
    }
  }, true)
}
// #endif
