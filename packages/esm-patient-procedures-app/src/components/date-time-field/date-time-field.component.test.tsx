import React, { useState } from 'react';
import { vi, describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DateTimeField } from './date-time-field.component';

interface HarnessProps {
  defaultValue?: Date | null;
  idPrefix?: string;
  onTimeValidityChange?: (isValid: boolean) => void;
}

const invalidTimeText = /enter a time between 01:00 and 12:59/i;

const Harness = ({ defaultValue = null, idPrefix = 'start', onTimeValidityChange }: HarnessProps) => {
  const [value, setValue] = useState<Date | null>(defaultValue);
  return (
    <div>
      <DateTimeField
        idPrefix={idPrefix}
        value={value}
        onChange={setValue}
        onTimeValidityChange={onTimeValidityChange}
      />
      <button onClick={() => setValue(null)}>Clear value</button>
      <output data-testid="iso">{value ? value.toISOString() : ''}</output>
      <output data-testid="hours">{value ? String(value.getHours()) : ''}</output>
      <output data-testid="minutes">{value ? String(value.getMinutes()) : ''}</output>
    </div>
  );
};

const pickDate = async (user: ReturnType<typeof userEvent.setup>, date = '2026-04-27') => {
  const dateInput = screen.getByLabelText(/^date$/i);
  await user.click(dateInput);
  await user.paste(date);
};

const enterTime = async (user: ReturnType<typeof userEvent.setup>, time: string) => {
  const timeInput = screen.getByLabelText(/^time$/i);
  await user.clear(timeInput);
  await user.type(timeInput, time);
};

describe('DateTimeField', () => {
  it('renders date, time, and AM/PM controls', () => {
    render(<Harness />);

    expect(screen.getByLabelText(/^date$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^time$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/am\/pm/i)).toBeInTheDocument();
  });

  it('disables the time and meridiem inputs until a date is picked', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    expect(screen.getByLabelText(/^time$/i)).toBeDisabled();
    expect(screen.getByLabelText(/am\/pm/i)).toBeDisabled();

    await pickDate(user);

    expect(screen.getByLabelText(/^time$/i)).toBeEnabled();
    expect(screen.getByLabelText(/am\/pm/i)).toBeEnabled();
  });

  it('combines a 12-hour time with the AM meridiem into a morning datetime', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await pickDate(user);
    await enterTime(user, '09:15');

    expect(screen.getByTestId('hours')).toHaveTextContent('9');
    expect(screen.getByTestId('minutes')).toHaveTextContent('15');
  });

  it('flips the underlying hour by 12 when the meridiem changes from AM to PM', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await pickDate(user);
    await enterTime(user, '02:30');
    expect(screen.getByTestId('hours')).toHaveTextContent('2');

    await user.selectOptions(screen.getByLabelText(/am\/pm/i), 'PM');

    expect(screen.getByTestId('hours')).toHaveTextContent('14');
    expect(screen.getByTestId('minutes')).toHaveTextContent('30');
  });

  it('treats 12:00 AM as midnight and 12:00 PM as noon', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await pickDate(user);
    await enterTime(user, '12:00');
    expect(screen.getByTestId('hours')).toHaveTextContent('0');

    await user.selectOptions(screen.getByLabelText(/am\/pm/i), 'PM');
    expect(screen.getByTestId('hours')).toHaveTextContent('12');
  });

  it('shows the midnight default when a date is first picked', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await pickDate(user);

    expect(screen.getByLabelText(/^time$/i)).toHaveValue('12:00');
    expect(screen.getByLabelText(/am\/pm/i)).toHaveValue('AM');
    expect(screen.getByTestId('hours')).toHaveTextContent(/^0$/);
    expect(screen.queryByText(invalidTimeText)).not.toBeInTheDocument();
  });

  it.each(['14:30', '25:99', '9'])('flags "%s" as an invalid time until it is corrected', async (invalidTime) => {
    const user = userEvent.setup();
    const onTimeValidityChange = vi.fn();
    render(<Harness onTimeValidityChange={onTimeValidityChange} />);

    await pickDate(user);
    await enterTime(user, invalidTime);

    expect(screen.getByText(invalidTimeText)).toBeInTheDocument();
    expect(onTimeValidityChange).toHaveBeenLastCalledWith(false);

    await enterTime(user, '09:15');

    expect(screen.queryByText(invalidTimeText)).not.toBeInTheDocument();
    expect(onTimeValidityChange).toHaveBeenLastCalledWith(true);
    expect(screen.getByTestId('hours')).toHaveTextContent(/^9$/);
    expect(screen.getByTestId('minutes')).toHaveTextContent(/^15$/);
  });

  it('flags a cleared time', async () => {
    const user = userEvent.setup();
    const onTimeValidityChange = vi.fn();
    render(<Harness defaultValue={new Date(2026, 3, 27, 14, 30)} onTimeValidityChange={onTimeValidityChange} />);

    await user.clear(screen.getByLabelText(/^time$/i));

    expect(screen.getByText(invalidTimeText)).toBeInTheDocument();
    expect(onTimeValidityChange).toHaveBeenLastCalledWith(false);
  });

  it('keeps the time when the date is cleared and picked again', async () => {
    const user = userEvent.setup();
    render(<Harness defaultValue={new Date(2026, 3, 27, 14, 30)} />);

    await user.click(screen.getByRole('button', { name: /clear value/i }));
    await pickDate(user, '2026-04-20');

    expect(screen.getByLabelText(/^time$/i)).toHaveValue('02:30');
    expect(screen.getByLabelText(/am\/pm/i)).toHaveValue('PM');
    expect(screen.getByTestId('hours')).toHaveTextContent(/^14$/);
    expect(screen.getByTestId('minutes')).toHaveTextContent(/^30$/);
  });

  it('defaults to midnight when a PM time and its date are both cleared before picking a new date', async () => {
    const user = userEvent.setup();
    render(<Harness defaultValue={new Date(2026, 3, 27, 14, 30)} />);

    await user.clear(screen.getByLabelText(/^time$/i));
    await user.click(screen.getByRole('button', { name: /clear value/i }));
    await pickDate(user, '2026-04-20');

    expect(screen.getByLabelText(/^time$/i)).toHaveValue('12:00');
    expect(screen.getByLabelText(/am\/pm/i)).toHaveValue('AM');
    expect(screen.getByTestId('hours')).toHaveTextContent(/^0$/);
  });

  it('reflects the meridiem of the initial value (PM)', () => {
    render(<Harness defaultValue={new Date(2026, 3, 27, 14, 30)} />);

    expect(screen.getByLabelText(/am\/pm/i)).toHaveValue('PM');
    expect(screen.getByLabelText(/^time$/i)).toHaveValue('02:30');
  });

  it('reflects the meridiem of the initial value (AM at midnight)', () => {
    render(<Harness defaultValue={new Date(2026, 3, 27, 0, 0)} />);

    expect(screen.getByLabelText(/am\/pm/i)).toHaveValue('AM');
    expect(screen.getByLabelText(/^time$/i)).toHaveValue('12:00');
  });

  it('uses the idPrefix prop for the rendered control ids', () => {
    render(<Harness idPrefix="end" />);

    expect(screen.getByLabelText(/^date$/i)).toHaveAttribute('id', 'end-date');
    expect(screen.getByLabelText(/^time$/i)).toHaveAttribute('id', 'end-time');
    expect(screen.getByLabelText(/am\/pm/i)).toHaveAttribute('id', 'end-meridiem');
  });

  it('keeps the date when only the time changes', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await pickDate(user, '2026-04-27');
    await enterTime(user, '09:15');

    expect(screen.getByTestId('iso')).toHaveTextContent(/^2026-04-27T/);
  });

  it('does not change the value when re-selecting the same meridiem', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await pickDate(user);
    await enterTime(user, '09:15');
    const before = screen.getByTestId('iso').textContent ?? '';

    await user.selectOptions(screen.getByLabelText(/am\/pm/i), 'AM');

    expect(screen.getByTestId('iso')).toHaveTextContent(before);
  });

  it('initialises with no value when defaultValue is null', () => {
    render(<Harness defaultValue={null} />);

    expect(screen.getByTestId('iso')).toBeEmptyDOMElement();
    expect(screen.getByLabelText(/am\/pm/i)).toHaveValue('AM');
  });
});
