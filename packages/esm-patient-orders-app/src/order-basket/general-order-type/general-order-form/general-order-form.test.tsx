import React from 'react';
import { vi, describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { showSnackbar } from '@openmrs/esm-framework';
import { type OrderBasketItem, postOrder, useOrderBasket } from '@openmrs/esm-patient-common-lib';
import { mockPatient } from 'tools';
import { createEmptyOrder, prepOrderPostData } from '../resources';
import { OrderForm } from './general-order-form.component';

const mockPostOrder = vi.mocked(postOrder);
const mockShowSnackbar = vi.mocked(showSnackbar);

vi.mock('@openmrs/esm-patient-common-lib', async () => ({
  ...((await vi.importActual('@openmrs/esm-patient-common-lib')) as object),
  postOrder: vi.fn(),
}));

describe('OrderForm', () => {
  it("shows the backend's error message when saving a revised order fails", async () => {
    const user = userEvent.setup();
    mockPostOrder.mockRejectedValueOnce({
      message: 'Server responded with 400 (Bad Request) for url /openmrs/ws/rest/v1/order',
      responseBody: {
        error: {
          message: 'Cannot have more than one active order for the same orderable and care setting at same time',
        },
      },
    });

    render(
      <OrderForm
        patient={mockPatient}
        initialOrder={{
          ...createEmptyOrder({ uuid: 'test-concept-uuid', display: 'Chest X-ray' }, null),
          action: 'REVISE',
        }}
        orderTypeUuid="test-order-type-uuid"
        closeWorkspace={vi.fn()}
        onCancel={vi.fn()}
        setHasUnsavedChanges={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /save order/i }));

    await waitFor(() =>
      expect(mockShowSnackbar).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'error',
          subtitle: 'Cannot have more than one active order for the same orderable and care setting at same time',
        }),
      ),
    );
  });

  it('keeps the other unsigned orders in the order basket when an active order is modified', async () => {
    const user = userEvent.setup();
    mockPostOrder.mockResolvedValueOnce({ ok: true } as Awaited<ReturnType<typeof postOrder>>);
    const mockCloseWorkspace = vi.fn();

    const revisedOrder: OrderBasketItem = {
      ...createEmptyOrder({ uuid: 'test-concept-uuid', display: 'Chest X-ray' }, null),
      action: 'REVISE',
      previousOrder: 'active-order-uuid',
    };
    // A pending change to the same active order, which the modification replaces
    const staleItem: OrderBasketItem = { ...revisedOrder, action: 'DISCONTINUE' };
    const newOrder = createEmptyOrder({ uuid: 'other-concept-uuid', display: 'Abdominal ultrasound' }, null);
    const drugOrder = { action: 'NEW', display: 'Aspirin 81mg' } as OrderBasketItem;

    const { result: medications } = renderHook(() => useOrderBasket(mockPatient, 'medications', prepOrderPostData));
    const { result: orders } = renderHook(() => useOrderBasket(mockPatient, 'test-order-type-uuid', prepOrderPostData));
    const { result: basket } = renderHook(() => useOrderBasket(mockPatient));
    act(() => {
      medications.current.setOrders([drugOrder]);
      orders.current.setOrders([newOrder, staleItem]);
    });
    expect(basket.current.orders).toHaveLength(3);

    render(
      <OrderForm
        patient={mockPatient}
        initialOrder={revisedOrder}
        orderTypeUuid="test-order-type-uuid"
        closeWorkspace={mockCloseWorkspace}
        onCancel={vi.fn()}
        setHasUnsavedChanges={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /save order/i }));

    await waitFor(() => expect(mockCloseWorkspace).toHaveBeenCalled());
    expect(mockPostOrder).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'REVISE', previousOrder: 'active-order-uuid' }),
    );
    expect(basket.current.orders).toEqual([drugOrder, newOrder]);
  });
});
