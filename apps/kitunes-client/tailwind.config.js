const { hairlineWidth } = require('nativewind/theme');

/** @type {import('tailwindcss').Config} */
module.exports = {
  presets: [require('nativewind/preset')],
  content: [
    './app/**/*.{js,ts,jsx,tsx}',
    './screens/**/*.{js,ts,jsx,tsx}',
    './components/**/*.{js,ts,jsx,tsx}',
    './lib/**/*.{js,ts,jsx,tsx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        background:               'var(--color-background)',
        'background-secondary':   'var(--color-background-secondary)',
        'background-elevated':    'var(--color-background-elevated)',
        'background-sheet':       'var(--color-background-sheet)',
        text:                     'var(--color-text)',
        'text-secondary':         'var(--color-text-secondary)',
        'text-dim':               'var(--color-text-dim)',
        border:                   'var(--color-border)',
        icon:                     'var(--color-icon)',
        'icon-secondary':         'var(--color-icon-secondary)',
        'icon-disabled':          'var(--color-icon-disabled)',
        'pill-background':        'var(--color-pill-background)',
        'pill-border':            'var(--color-pill-border)',
        'active-row':             'var(--color-active-row)',
        'seek-fill':              'var(--color-seek-fill)',
        'seek-buffer':            'var(--color-seek-buffer)',
        'seek-track':             'var(--color-seek-track)',
        'input-background':       'var(--color-input-background)',
        accent:                   '#0a84ff',
        danger:                   '#ff453a',
      },
      fontSize: {
        '2xs': 'calc(0.6875rem * var(--font-scale, 1))',
        xs:    'calc(0.75rem   * var(--font-scale, 1))',
        sm:    'calc(0.8125rem * var(--font-scale, 1))',
        base:  'calc(0.9375rem * var(--font-scale, 1))',
        lg:    'calc(1rem      * var(--font-scale, 1))',
        xl:    'calc(1.0625rem * var(--font-scale, 1))',
        '2xl': 'calc(1.25rem  * var(--font-scale, 1))',
      },
      borderWidth: {
        hairline: hairlineWidth(),
      },
    },
  },
  plugins: [],
};
