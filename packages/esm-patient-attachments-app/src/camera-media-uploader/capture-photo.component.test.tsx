import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { showModal, type UploadedFile } from '@openmrs/esm-framework';
import { useAllowedFileExtensions } from '@openmrs/esm-patient-common-lib';
import CapturePhoto from './capture-photo.component';

const mockShowModal = vi.mocked(showModal);
const mockUseAllowedFileExtensions = vi.mocked(useAllowedFileExtensions);

vi.mock('@openmrs/esm-patient-common-lib', () => ({
  useAllowedFileExtensions: vi.fn(),
}));

describe('CapturePhoto', () => {
  const closeModal = vi.fn();

  beforeEach(() => {
    closeModal.mockClear();
    mockShowModal.mockReturnValue(closeModal);
    mockUseAllowedFileExtensions.mockReturnValue({
      allowedFileExtensions: ['pdf', 'PNG', 'jpeg', 'txt'],
      error: undefined,
      isLoading: false,
    });
  });

  it('renders a clickable add image area without an edit button when no photo is set', async () => {
    const user = userEvent.setup();
    render(<CapturePhoto onCapturePhoto={vi.fn()} />);

    const addButton = screen.getByRole('button', { name: /add image/i });
    expect(addButton).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^edit$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument();

    await user.click(addButton);

    expect(mockShowModal).toHaveBeenCalledWith(
      'capture-photo-modal',
      expect.objectContaining({
        allowedExtensions: ['png', 'jpeg'],
        cameraOnly: false,
        collectDescription: false,
        title: 'Add image',
      }),
    );
  });

  it('falls back to default image extensions when the backend list is empty', async () => {
    const user = userEvent.setup();
    mockUseAllowedFileExtensions.mockReturnValue({
      allowedFileExtensions: [],
      error: undefined,
      isLoading: false,
    });
    render(<CapturePhoto onCapturePhoto={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /add image/i }));

    expect(mockShowModal).toHaveBeenCalledWith(
      'capture-photo-modal',
      expect.objectContaining({
        allowedExtensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'],
      }),
    );
  });

  it('disables image capture when no image extensions are permitted', async () => {
    const user = userEvent.setup();
    mockUseAllowedFileExtensions.mockReturnValue({
      allowedFileExtensions: ['pdf', 'txt'],
      error: undefined,
      isLoading: false,
    });
    render(<CapturePhoto onCapturePhoto={vi.fn()} />);

    const addButton = screen.getByRole('button', { name: /add image/i });
    expect(addButton).toBeDisabled();

    await user.click(addButton);
    expect(mockShowModal).not.toHaveBeenCalled();
  });

  it('disables image capture while allowed extensions are loading or fail to load', () => {
    mockUseAllowedFileExtensions.mockReturnValue({
      allowedFileExtensions: undefined,
      error: new Error('Network error'),
      isLoading: false,
    });
    const { rerender } = render(<CapturePhoto onCapturePhoto={vi.fn()} />);
    expect(screen.getByRole('button', { name: /add image/i })).toBeDisabled();

    mockUseAllowedFileExtensions.mockReturnValue({
      allowedFileExtensions: undefined,
      error: undefined,
      isLoading: true,
    });
    rerender(<CapturePhoto onCapturePhoto={vi.fn()} />);
    expect(screen.getByRole('button', { name: /add image/i })).toBeDisabled();
  });

  it('shows edit and delete buttons when a photo is present and clears the photo on delete', async () => {
    const user = userEvent.setup();
    const onCapturePhoto = vi.fn();
    const onDeletePhoto = vi.fn();
    render(
      <CapturePhoto
        initialState="https://example.org/patient-photo.png"
        onCapturePhoto={onCapturePhoto}
        onDeletePhoto={onDeletePhoto}
      />,
    );

    expect(screen.getByAltText(/image preview/i)).toHaveAttribute('src', '/patient-photo.png');
    expect(screen.getByRole('button', { name: /^edit$/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    expect(mockShowModal).toHaveBeenLastCalledWith(
      'delete-photo-modal',
      expect.objectContaining({
        close: expect.any(Function),
        onConfirm: expect.any(Function),
      }),
    );

    const deleteModalProps = mockShowModal.mock.calls.at(-1)?.[1] as {
      close: () => void;
      onConfirm: () => void;
    };
    act(() => {
      deleteModalProps.close();
    });
    expect(closeModal).toHaveBeenCalledTimes(1);
    expect(onDeletePhoto).not.toHaveBeenCalled();
    expect(screen.getByAltText(/image preview/i)).toHaveAttribute('src', '/patient-photo.png');

    act(() => {
      deleteModalProps.onConfirm();
    });
    expect(closeModal).toHaveBeenCalledTimes(2);
    closeModal.mockClear();

    expect(onDeletePhoto).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /add image/i })).toBeInTheDocument();
    expect(screen.queryByAltText(/image preview/i)).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /^edit$/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /add image/i }));
    const modalProps = mockShowModal.mock.calls.at(-1)?.[1] as {
      saveFile: (file: UploadedFile) => Promise<void>;
    };
    await act(async () => {
      await modalProps.saveFile({
        base64Content: 'data:image/png;base64,new-photo',
        fileName: 'photo.png',
        fileType: 'image',
        fileDescription: '',
        status: 'uploading',
      });
    });

    await waitFor(() =>
      expect(screen.getByAltText(/image preview/i)).toHaveAttribute('src', 'data:image/png;base64,new-photo'),
    );
    expect(onCapturePhoto).toHaveBeenCalledWith('data:image/png;base64,new-photo', expect.any(String));
    expect(closeModal).toHaveBeenCalledTimes(1);
  });

  it('hides the delete button for a saved photo when onDeletePhoto is not provided', () => {
    render(<CapturePhoto initialState="https://example.org/patient-photo.png" onCapturePhoto={vi.fn()} />);

    expect(screen.getByAltText(/image preview/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^edit$/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument();
  });

  it('shows the delete button and clears a staged photo via onCapturePhoto when onDeletePhoto is not provided', async () => {
    const user = userEvent.setup();
    const onCapturePhoto = vi.fn();
    render(<CapturePhoto onCapturePhoto={onCapturePhoto} />);

    await user.click(screen.getByRole('button', { name: /add image/i }));
    const modalProps = mockShowModal.mock.calls.at(-1)?.[1] as {
      saveFile: (file: UploadedFile) => Promise<void>;
    };
    await act(async () => {
      await modalProps.saveFile({
        base64Content: 'data:image/png;base64,staged-photo',
        fileName: 'photo.png',
        fileType: 'image',
        fileDescription: '',
        status: 'uploading',
      });
    });

    expect(screen.getByAltText(/image preview/i)).toHaveAttribute('src', 'data:image/png;base64,staged-photo');
    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    const deleteModalProps = mockShowModal.mock.calls.at(-1)?.[1] as { onConfirm: () => void };
    act(() => {
      deleteModalProps.onConfirm();
    });

    expect(onCapturePhoto).toHaveBeenLastCalledWith('', '');
    expect(screen.getByRole('button', { name: /add image/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /^edit$/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument();
    });
  });

  it('reverts to initialState when deleting a newly staged replacement without onDeletePhoto', async () => {
    const user = userEvent.setup();
    const onCapturePhoto = vi.fn();
    render(<CapturePhoto initialState="https://example.org/saved-photo.png" onCapturePhoto={onCapturePhoto} />);

    await user.click(screen.getByRole('button', { name: /^edit$/i }));
    const modalProps = mockShowModal.mock.calls.at(-1)?.[1] as {
      saveFile: (file: UploadedFile) => Promise<void>;
    };
    await act(async () => {
      await modalProps.saveFile({
        base64Content: 'data:image/png;base64,replacement-photo',
        fileName: 'photo.png',
        fileType: 'image',
        fileDescription: '',
        status: 'uploading',
      });
    });

    expect(screen.getByAltText(/image preview/i)).toHaveAttribute('src', 'data:image/png;base64,replacement-photo');
    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    const deleteModalProps = mockShowModal.mock.calls.at(-1)?.[1] as { onConfirm: () => void };
    act(() => {
      deleteModalProps.onConfirm();
    });

    expect(onCapturePhoto).toHaveBeenLastCalledWith('', '');
    expect(screen.getByAltText(/image preview/i)).toHaveAttribute('src', '/saved-photo.png');
    expect(screen.queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument();
  });

  it('resolves cross-origin saved photo URLs to same-origin paths while keeping data URLs intact', () => {
    render(
      <CapturePhoto
        initialState="https://dev3.openmrs.org/openmrs/ws/rest/v1/obs/123/value"
        onCapturePhoto={vi.fn()}
        onDeletePhoto={vi.fn()}
      />,
    );

    expect(screen.getByAltText(/image preview/i)).toHaveAttribute('src', '/openmrs/ws/rest/v1/obs/123/value');
    expect(screen.getByRole('button', { name: /^edit$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^delete$/i })).toBeInTheDocument();
  });
});
