import type { Meta, StoryObj } from '@storybook/react';
import { CalendarCheck, Send } from 'lucide-react';
import { Button } from './Button';
import { Logo } from './Logo';
import { StatusBadge } from './StatusBadge';

const meta: Meta = { title: 'Design system' };
export default meta;

export const Logos: StoryObj = {
  render: () => (
    <div className="flex items-end gap-10">
      <Logo variant="stacked" className="h-32" />
      <Logo variant="mark" className="h-20" />
      <Logo variant="wordmark" className="h-6" />
      <div className="bg-charcoal-900 p-6">
        <Logo variant="stacked" tone="onDark" className="h-32" />
      </div>
    </div>
  ),
};

export const Buttons: StoryObj = {
  render: () => (
    <div className="flex max-w-sm flex-col gap-3">
      <Button icon={<Send size={18} />}>Submit log</Button>
      <Button variant="secondary" icon={<CalendarCheck size={18} />}>View calendar</Button>
      <Button variant="ghost">Cancel</Button>
      <Button variant="danger">Report incident</Button>
      <Button size="field" icon={<Send size={22} />}>Submit log (field size)</Button>
      <Button loading>Saving</Button>
    </div>
  ),
};

export const Status: StoryObj = {
  render: () => (
    <div className="flex gap-2">
      <StatusBadge tone="onTrack" label="On track" />
      <StatusBadge tone="atRisk" label="At risk" />
      <StatusBadge tone="delayed" label="Delayed" />
      <StatusBadge tone="notStarted" label="Not started" />
    </div>
  ),
};

export const Divider: StoryObj = { render: () => <div className="beam-divider w-80" /> };
