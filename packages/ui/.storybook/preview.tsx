import type { Preview } from '@storybook/react';
import './preview.css';

const preview: Preview = {
  globalTypes: {
    theme: { description: 'Theme', defaultValue: 'light', toolbar: { items: ['light', 'dark'], dynamicTitle: true } },
  },
  decorators: [
    (Story, ctx) => (
      <div className={ctx.globals.theme === 'dark' ? 'dark' : ''}>
        <div className="bg-surface text-fg p-6">
          <Story />
        </div>
      </div>
    ),
  ],
};
export default preview;
