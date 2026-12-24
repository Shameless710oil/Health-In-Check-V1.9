// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import barcodeHandler, {
  clearServerBarcodeCache,
  getServerBarcodeCacheSize,
} from '../api/barcode';
import {
  normalizeBarcode,
  isValidBarcode,
  parseIngredientsText,
  lookupBarcode,
} from '../services/barcodeService';
import Scanner from '../components/Scanner';

function createMockRes() {
  return {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: null as any,
    setHeader(name: string, value: string) {
      this.headers[name] = value;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
}

describe('GET /api/barcode Serverless Endpoint', () => {
  beforeEach(() => {
    clearServerBarcodeCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('rejects non-GET requests with 405 and invalid barcodes with 400', async () => {
    const resMethod = createMockRes();
    await barcodeHandler({ method: 'POST', query: { code: '049000006346' } }, resMethod);
    expect(resMethod.statusCode).toBe(405);

    for (const invalidCode of ['', '12345', '123456789012345', '0490-ABCD-6346']) {
      const res = createMockRes();
      await barcodeHandler({ method: 'GET', query: { code: invalidCode } }, res);
      expect(res.statusCode).toBe(400);
      expect(res.body.error).toMatch(/8–14 digit/i);
    }
  });

  it('queries Open Food Facts v2 with User-Agent, parses ingredients, sets Cache-Control, and caches hits', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        status: 1,
        product: {
          product_name_en: 'Classic Cola',
          brands: 'FizzCo',
          ingredients_text_en:
            'Ingredients: Carbonated Water, High Fructose Corn Syrup, Caramel Color (E150d, sulfites); Phosphoric Acid, Natural Flavors, caffeine, Carbonated Water.',
          nova_group: 4,
          nutriscore_grade: 'e',
          image_front_small_url: 'https://images.openfoodfacts.org/cola.jpg',
        },
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const res1 = createMockRes();
    await barcodeHandler({ method: 'GET', query: { code: '04900-00063 46' } }, res1);

    expect(res1.statusCode).toBe(200);
    expect(res1.body.cached).toBe(false);
    expect(res1.headers['Cache-Control']).toBe(
      'public, s-maxage=3600, stale-while-revalidate=86400'
    );
    expect(res1.body.product).toEqual({
      barcode: '049000006346',
      productName: 'Classic Cola',
      brand: 'FizzCo',
      ingredients: [
        'Carbonated Water',
        'High Fructose Corn Syrup',
        'Caramel Color (E150d, sulfites)',
        'Phosphoric Acid',
        'Natural Flavors',
        'caffeine',
      ],
      rawIngredientsText:
        'Ingredients: Carbonated Water, High Fructose Corn Syrup, Caramel Color (E150d, sulfites); Phosphoric Acid, Natural Flavors, caffeine, Carbonated Water.',
      novaGroup: 4,
      nutriScore: 'E',
      imageUrl: 'https://images.openfoodfacts.org/cola.jpg',
      source: 'openfoodfacts',
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = mockFetch.mock.calls[0];
    expect(calledUrl).toBe('https://world.openfoodfacts.org/api/v2/product/049000006346.json');
    expect(calledInit.headers['User-Agent']).toBe(
      'Health-In-Check/2.0 (https://health-in-check-v1-9.vercel.app)'
    );

    // Second lookup hits 24-hour in-memory cache without another network call
    const res2 = createMockRes();
    await barcodeHandler({ method: 'GET', query: { code: '049000006346' } }, res2);
    expect(res2.statusCode).toBe(200);
    expect(res2.body.cached).toBe(true);
    expect(res2.body.product.productName).toBe('Classic Cola');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to product.ingredients[].text when ingredients_text is empty', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        status: 1,
        product: {
          product_name: 'Organic Rolled Oats',
          ingredients: [
            { id: 'en:rolled-oats', text: 'Organic Whole Grain Rolled Oats' },
            { id: 'en:salt', text: 'Sea Salt' },
            { id: 'en:salt-dup', text: 'sea salt' },
          ],
          nova_group: 1,
        },
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const res = createMockRes();
    await barcodeHandler({ method: 'GET', query: { code: '001111085605' } }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.product.ingredients).toEqual(['Organic Whole Grain Rolled Oats', 'Sea Salt']);
    expect(res.body.product.novaGroup).toBe(1);
  });

  it('returns 404 with friendly message when product is missing or has no ingredients', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({ status: 0 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          status: 1,
          product: {
            product_name: 'Mystery Bar',
            ingredients_text_en: '',
            ingredients: [],
          },
        }),
      });
    vi.stubGlobal('fetch', mockFetch);

    const notFoundRes = createMockRes();
    await barcodeHandler({ method: 'GET', query: { code: '999999999999' } }, notFoundRes);
    expect(notFoundRes.statusCode).toBe(404);
    expect(notFoundRes.body.error).toMatch(/photo|label/i);

    const noIngredientsRes = createMockRes();
    await barcodeHandler({ method: 'GET', query: { code: '888888888888' } }, noIngredientsRes);
    expect(noIngredientsRes.statusCode).toBe(404);
    expect(noIngredientsRes.body.error).toMatch(/ingredient list is missing/i);
  });

  it('caps in-memory cache at 200 entries', async () => {
    const mockFetch = vi.fn().mockImplementation(async (url: string) => {
      const code = url.match(/(\d+)\.json$/)?.[1] || '00000000';
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 1,
          product: {
            product_name: `Product ${code}`,
            ingredients_text_en: 'Water, Salt',
          },
        }),
      };
    });
    vi.stubGlobal('fetch', mockFetch);

    for (let i = 0; i < 205; i++) {
      const code = String(10000000 + i);
      const res = createMockRes();
      await barcodeHandler({ method: 'GET', query: { code } }, res);
      expect(res.statusCode).toBe(200);
    }

    expect(getServerBarcodeCacheSize()).toBe(200);
  });
});

describe('services/barcodeService.ts', () => {
  it('normalizes and validates UPC/EAN barcodes and parses parenthetical ingredient lists cleanly', () => {
    expect(normalizeBarcode(' 04900-00063 46 ')).toBe('049000006346');
    expect(isValidBarcode('04900-00063 46')).toBe(true);
    expect(isValidBarcode('12345678')).toBe(true);
    expect(isValidBarcode('1234567')).toBe(false);
    expect(isValidBarcode('123456789012345')).toBe(false);
    expect(isValidBarcode('abc12345')).toBe(false);

    const parsed = parseIngredientsText(
      'Enriched Flour (_Wheat_ Flour, Niacin, Reduced Iron [Ferrous Sulfate]), Palm Oil; Salt. Contains 2% or less of: Red 40, Yellow 5, salt.'
    );
    expect(parsed).toEqual([
      'Enriched Flour (Wheat Flour, Niacin, Reduced Iron [Ferrous Sulfate])',
      'Palm Oil',
      'Salt',
      'Red 40',
      'Yellow 5',
    ]);
  });

  it('calls /api/barcode first and returns product info on success', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        cached: false,
        product: {
          barcode: '049000006346',
          productName: 'Classic Cola',
          ingredients: ['Carbonated Water', 'High Fructose Corn Syrup'],
          novaGroup: 4,
          source: 'openfoodfacts',
        },
      }),
    });

    const product = await lookupBarcode('04900-00063-46', mockFetch as unknown as typeof fetch);
    expect(product.productName).toBe('Classic Cola');
    expect(product.novaGroup).toBe(4);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][0]).toBe('/api/barcode?code=049000006346');
  });

  it('falls back to direct Open Food Facts v2 when relative /api/barcode proxy fails', async () => {
    const mockFetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to parse URL from /api/barcode?code=049000006346'))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          status: 1,
          product: {
            product_name_en: 'Almond Butter',
            brands: 'PureNut',
            ingredients_text_en: 'Dry Roasted Almonds, Sea Salt',
            nova_group: 2,
          },
        }),
      });

    const product = await lookupBarcode('049000006346', mockFetch as unknown as typeof fetch);
    expect(product).toEqual({
      barcode: '049000006346',
      productName: 'Almond Butter',
      brand: 'PureNut',
      ingredients: ['Dry Roasted Almonds', 'Sea Salt'],
      rawIngredientsText: 'Dry Roasted Almonds, Sea Salt',
      novaGroup: 2,
      source: 'openfoodfacts',
    });
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch.mock.calls[1][0]).toBe(
      'https://world.openfoodfacts.org/api/v2/product/049000006346.json'
    );
  });

  it('throws immediately on invalid barcode without invoking fetch', async () => {
    const mockFetch = vi.fn();
    await expect(lookupBarcode('1234', mockFetch as unknown as typeof fetch)).rejects.toThrow(
      /8–14 digit/i
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('Scanner Component Barcode Lookup & Live Camera UI', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (window as any).BarcodeDetector;
  });

  it('looks up an entered UPC barcode and forwards structured payload to onScanComplete', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        cached: false,
        product: {
          barcode: '049000006346',
          productName: 'Sparkling Citrus Soda',
          ingredients: ['Carbonated Water', 'Citric Acid', 'Yellow 5'],
          novaGroup: 4,
          source: 'openfoodfacts',
        },
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const handleScanStart = vi.fn();
    const handleScanComplete = vi.fn();

    render(
      <Scanner
        onScanStart={handleScanStart}
        onScanComplete={handleScanComplete}
        isSubscribed={true}
      />
    );

    expect(screen.getByText(/Scan \/ Enter Barcode \(UPC \/ EAN\)/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/UPC or EAN barcode/i), {
      target: { value: '04900-00063 46' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Look Up/i }));

    await waitFor(() => {
      expect(handleScanStart).toHaveBeenCalledTimes(1);
      expect(handleScanComplete).toHaveBeenCalledWith(
        '',
        JSON.stringify({
          productName: 'Sparkling Citrus Soda',
          ingredients: ['Carbonated Water', 'Citric Acid', 'Yellow 5'],
          barcode: '049000006346',
          novaGroup: 4,
        })
      );
    });
  });

  it('shows a clear inline error inviting label photo when barcode is not found', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({
        error:
          'We could not find this barcode in Open Food Facts. Try snapping a photo of the ingredient label instead!',
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const handleScanStart = vi.fn();
    const handleScanComplete = vi.fn();

    render(
      <Scanner
        onScanStart={handleScanStart}
        onScanComplete={handleScanComplete}
        isSubscribed={true}
      />
    );

    fireEvent.change(screen.getByLabelText(/UPC or EAN barcode/i), {
      target: { value: '999999999999' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Look Up/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/not find this barcode/i);
    expect(alert).toHaveTextContent(/photo|label/i);
    expect(handleScanStart).not.toHaveBeenCalled();
    expect(handleScanComplete).not.toHaveBeenCalled();
  });

  it('supports live BarcodeDetector camera scanning with Stop cleanup and unmount cleanup', async () => {
    const playSpy = vi
      .spyOn(window.HTMLMediaElement.prototype, 'play')
      .mockResolvedValue(undefined);
    const stopTrack = vi.fn();
    const mockStream = {
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream;

    const getUserMedia = vi.fn().mockResolvedValue(mockStream);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const detectMock = vi.fn().mockResolvedValue([]);
    class MockBarcodeDetector {
      detect = detectMock;
    }
    (window as any).BarcodeDetector = MockBarcodeDetector;

    const { unmount } = render(<Scanner onScanComplete={vi.fn()} isSubscribed={true} />);

    const liveBtn = screen.getByRole('button', { name: /Scan Barcode Live/i });
    fireEvent.click(liveBtn);

    await waitFor(() => {
      expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: 'environment' } });
      expect(screen.getByRole('button', { name: /Stop/i })).toBeInTheDocument();
    });

    // Clicking Stop cleanly stops camera tracks
    fireEvent.click(screen.getByRole('button', { name: /Stop/i }));
    expect(stopTrack).toHaveBeenCalledTimes(1);

    // Restart and verify unmount also stops camera tracks automatically
    fireEvent.click(screen.getByRole('button', { name: /Scan Barcode Live/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Stop/i })).toBeInTheDocument();
    });
    unmount();
    expect(stopTrack).toHaveBeenCalledTimes(2);
    playSpy.mockRestore();
  });

  it('auto-stops live camera and triggers lookup when BarcodeDetector detects a valid barcode', async () => {
    const playSpy = vi
      .spyOn(window.HTMLMediaElement.prototype, 'play')
      .mockResolvedValue(undefined);
    const stopTrack = vi.fn();
    const mockStream = {
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream;

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue(mockStream) },
    });

    class MockBarcodeDetector {
      detect = vi.fn().mockResolvedValue([{ rawValue: '049000006346', format: 'upc_a' }]);
    }
    (window as any).BarcodeDetector = MockBarcodeDetector;

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        cached: false,
        product: {
          barcode: '049000006346',
          productName: 'Classic Cola',
          ingredients: ['Carbonated Water', 'Sugar'],
          novaGroup: 4,
          source: 'openfoodfacts',
        },
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const handleScanStart = vi.fn();
    const handleScanComplete = vi.fn();

    render(
      <Scanner
        onScanStart={handleScanStart}
        onScanComplete={handleScanComplete}
        isSubscribed={true}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Scan Barcode Live/i }));

    await waitFor(
      () => {
        expect(stopTrack).toHaveBeenCalled();
        expect(handleScanStart).toHaveBeenCalledTimes(1);
        expect(handleScanComplete).toHaveBeenCalledWith(
          '',
          JSON.stringify({
            productName: 'Classic Cola',
            ingredients: ['Carbonated Water', 'Sugar'],
            barcode: '049000006346',
            novaGroup: 4,
          })
        );
      },
      { timeout: 2000 }
    );
    playSpy.mockRestore();
  });
});
