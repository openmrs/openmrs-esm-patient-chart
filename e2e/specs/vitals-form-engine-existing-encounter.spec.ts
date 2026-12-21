import { type APIRequestContext, type Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { type Visit } from '@openmrs/esm-framework';
import { test } from '../core';
import { getProvider, type Patient } from '../commands';
import { BiometricsAndVitalsPage, VisitsPage } from '../pages';

/**
 * `vitals.useFormEngine` on, and the active visit has more than one vitals encounter.
 *
 * `vitals-biometrics-form.workspace.tsx` looks up the first visit encounter whose form is `vitals.formUuid` and hands
 * it to the form engine as `encounterUuid`, ignoring `editEncounterUuid`. The form engine honours it and opens that
 * encounter in edit mode, so the table's Edit action can open the wrong encounter.
 *
 * Entry points: the vitals table's Edit launches the vitals workspace (the lookup applies). "Add" on the vitals
 * overview launches `patient-form-entry-workspace` instead and always creates a new encounter.
 */

const vitalsEncounterTypeUuid = '67a71486-1a54-468f-ac3e-7091a9a79584'; // default of `vitals.encounterTypeUuid`
const pulseConceptUuid = '5087AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

/**
 * Creates a minimal JSON form (a single `Pulse` number question) through REST, the same way the form builder
 * does it: upload the schema as clobdata, then attach it to the form as an `AmpathJsonSchema` resource.
 * Not every backend has a JSON vitals form, so the test brings its own.
 */
async function createVitalsForm(api: APIRequestContext): Promise<string> {
  const name = `E2E vitals ${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const formRes = await api.post('form', {
    data: { name, version: '1', published: true, retired: false, encounterType: vitalsEncounterTypeUuid },
  });
  expect(formRes.ok(), `creating form failed: ${formRes.status()}`).toBeTruthy();
  const { uuid } = await formRes.json();

  const schema = {
    name,
    uuid,
    encounterType: vitalsEncounterTypeUuid,
    processor: 'EncounterFormProcessor',
    referencedForms: [],
    pages: [
      {
        label: 'Vitals',
        sections: [
          {
            label: 'Vitals',
            isExpanded: 'true',
            questions: [
              {
                id: 'pulse',
                label: 'Pulse',
                type: 'obs',
                questionOptions: { rendering: 'number', concept: pulseConceptUuid },
              },
            ],
          },
        ],
      },
    ],
  };
  const clobRes = await api.post('clobdata', {
    multipart: {
      file: { name: 'schema.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(schema)) },
    },
  });
  expect(clobRes.ok(), `uploading schema failed: ${clobRes.status()}`).toBeTruthy();
  const valueReference = (await clobRes.text()).replace(/"/g, '').trim();

  const resourceRes = await api.post(`form/${uuid}/resource`, {
    data: { name: 'JSON schema', dataType: 'AmpathJsonSchema', valueReference },
  });
  expect(resourceRes.ok(), `attaching schema failed: ${resourceRes.status()}`).toBeTruthy();
  return uuid;
}

async function deleteVitalsForm(api: APIRequestContext, uuid: string) {
  // purge fails once encounters reference the form, in which case just retire it
  const purged = await api.delete(`form/${uuid}?purge=true`);
  if (!purged.ok()) {
    await api.delete(`form/${uuid}`);
  }
}

interface VitalsEncounter {
  uuid: string;
  obs: Array<{ concept: { uuid: string }; value: number }>;
}

async function createVitalsEncounter(
  api: APIRequestContext,
  formUuid: string,
  patient: Patient,
  visit: Visit,
  pulse: number,
) {
  const provider = await getProvider(api);
  const res = await api.post('encounter', {
    data: {
      encounterDatetime: new Date().toISOString(),
      form: formUuid,
      encounterType: vitalsEncounterTypeUuid,
      patient: patient.uuid,
      visit: visit.uuid,
      location: process.env.E2E_LOGIN_DEFAULT_LOCATION_UUID,
      encounterProviders: [{ encounterRole: '240b26f9-dd88-4172-823d-4a8bfeb7841f', provider: provider.uuid }],
      // the form engine matches obs to questions through these two fields, so they are needed for edit-mode prefill
      obs: [
        {
          concept: pulseConceptUuid,
          value: pulse,
          formFieldNamespace: 'rfe-forms',
          formFieldPath: 'rfe-forms-pulse',
        },
      ],
    },
  });
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as { uuid: string };
}

async function getVitalsEncounters(api: APIRequestContext, patient: Patient): Promise<Array<VitalsEncounter>> {
  const res = await api.get(
    `encounter?patient=${patient.uuid}&encounterType=${vitalsEncounterTypeUuid}` +
      `&v=custom:(uuid,obs:(concept:(uuid),value))`,
  );
  expect(res.ok()).toBeTruthy();
  return (await res.json()).results;
}

const pulsesOf = (encounter: VitalsEncounter) =>
  encounter.obs.filter((o) => o.concept.uuid === pulseConceptUuid).map((o) => o.value);

test.describe('Vitals form engine when the visit already has a vitals encounter', () => {
  let vitalsFormUuid: string;
  let existingEncounter: { uuid: string };

  test.beforeEach(async ({ page, api, patient, visit }) => {
    vitalsFormUuid = await createVitalsForm(api);

    // Turn on `vitals.useFormEngine` for this page only (same storage the implementer tools write to)
    await page.addInitScript(
      (config) => {
        window.localStorage.setItem('openmrs:temporaryConfig', JSON.stringify(config));
      },
      {
        '@openmrs/esm-patient-vitals-app': {
          vitals: { useFormEngine: true, formUuid: vitalsFormUuid, encounterTypeUuid: vitalsEncounterTypeUuid },
        },
      },
    );

    existingEncounter = await createVitalsEncounter(api, vitalsFormUuid, patient, visit, 65);
  });

  test.afterEach(async ({ api }) => {
    await deleteVitalsForm(api, vitalsFormUuid);
  });

  test('Edit on a vitals table row opens THAT encounter, not another vitals encounter of the visit', async ({
    page,
    api,
    patient,
    visit,
  }) => {
    const vitalsPage = new BiometricsAndVitalsPage(page);

    await test.step('Given the visit has a second vitals encounter with a pulse of 70', async () => {
      await createVitalsEncounter(api, vitalsFormUuid, patient, visit, 70);
    });

    await test.step('When I click `Edit` on the row with the pulse of 65', async () => {
      await vitalsPage.goTo(patient.uuid);
      const row = vitalsPage.vitalsTable().locator('tbody > tr').filter({ hasText: '65' });
      await row.getByRole('button', { name: /edit or delete vitals and biometrics/i }).click();
      await page.getByRole('menuitem', { name: /edit/i }).click();
    });

    await test.step('Then the form engine opens the encounter I clicked', async () => {
      await expect(page.getByRole('spinbutton', { name: /pulse/i })).toHaveValue('65');
    });
  });

  test('"Add" on the vitals overview CREATES a new vitals encounter', async ({ page, api, patient }) => {
    const vitalsPage = new BiometricsAndVitalsPage(page);

    await test.step('When I click `Add` on the vitals and biometrics page', async () => {
      await vitalsPage.goTo(patient.uuid);
      await page.getByRole('button', { name: /^add(\s+vitals)?$/i }).click();
    });

    await test.step('Then the form opens empty, i.e. in enter mode', async () => {
      await expect(page.getByRole('spinbutton', { name: /pulse/i })).toBeVisible();
      await expect(page.getByRole('spinbutton', { name: /pulse/i })).toHaveValue('');
    });

    await test.step('When I enter a pulse of 80 and save', async () => {
      await page.getByRole('spinbutton', { name: /pulse/i }).fill('80');
      await saveForm(page);
    });

    await test.step('Then there are now TWO vitals encounters, and the original is untouched', async () => {
      await expect.poll(async () => (await getVitalsEncounters(api, patient)).length, { timeout: 30_000 }).toBe(2);
      const encounters = await getVitalsEncounters(api, patient);
      expect(encounters.find((e) => e.uuid === existingEncounter.uuid)).toBeDefined();
      expect(encounters.flatMap(pulsesOf).sort()).toEqual([65, 80]);
    });
  });
});

async function saveForm(page: Page) {
  await page.getByRole('button', { name: /^save$|save and close/i }).click();
}
