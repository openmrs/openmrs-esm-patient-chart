import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DeletePhotoModal from './delete-photo.modal';

describe('DeletePhotoModal', () => {
  it('renders confirmation copy and triggers cancel or confirm handlers', async () => {
    const user = userEvent.setup();
    const close = vi.fn();
    const onConfirm = vi.fn();

    render(<DeletePhotoModal close={close} onConfirm={onConfirm} />);

    expect(screen.getByText(/are you sure you want to delete this photo\?/i)).toBeInTheDocument();
    expect(screen.getByText(/this photo will be removed from the patient registration form\./i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^cancel$/i }));
    expect(close).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
