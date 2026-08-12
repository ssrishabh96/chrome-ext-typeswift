// TypeSwift — Onboarding Script

'use strict';

document.addEventListener('DOMContentLoaded', () => {
  const btn = document.getElementById('btn-get-started');

  if (btn) {
    btn.addEventListener('click', () => {
      // Try to open the side panel by focusing the current tab
      // Since we can't directly open side panel from a tab page,
      // we instruct the user
      btn.textContent = '✅ Click the ⚡ icon in your toolbar!';
      btn.style.background = '#22c55e';
      btn.disabled = true;

      // Close this tab after a brief delay
      setTimeout(() => {
        window.close();
      }, 2000);
    });
  }

  // Animate steps on scroll
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.style.opacity = '1';
          entry.target.style.transform = 'translateY(0)';
        }
      });
    },
    { threshold: 0.1 }
  );

  document.querySelectorAll('.ob-step').forEach((step, i) => {
    step.style.opacity = '0';
    step.style.transform = 'translateY(20px)';
    step.style.transition = `opacity 0.4s ease ${i * 0.1}s, transform 0.4s ease ${i * 0.1}s`;
    observer.observe(step);
  });

  // Check for reduced motion
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.querySelectorAll('.ob-step').forEach((step) => {
      step.style.opacity = '1';
      step.style.transform = 'translateY(0)';
      step.style.transition = 'none';
    });
  }
});
