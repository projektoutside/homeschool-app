import { Capacitor, registerPlugin } from '@capacitor/core';

const WorksheetDocuments = registerPlugin<{
    print(options: { title: string; html: string }): Promise<void>;
    saveHtml(options: { filename: string; html: string }): Promise<void>;
}>('WorksheetDocuments');

export const hasNativeWorksheetDocuments = () => Capacitor.isPluginAvailable('WorksheetDocuments');

export async function saveNativeWorksheet(response: Response, filename: string): Promise<void> {
    if (!response.ok || !response.headers.get('content-type')?.toLowerCase().includes('text/html')) {
        throw new Error('The worksheet download is unavailable. Please try again.');
    }
    await WorksheetDocuments.saveHtml({ filename, html: await response.text() });
}

const fallbackInstructions = 'Use your browser’s Print or Share menu to print or save as PDF.';

function buildPrintDocument(source: Document): string {
    const root = source.documentElement.cloneNode(true) as HTMLElement;
    root.querySelectorAll('script, iframe, object, embed, meta[http-equiv], base').forEach((node) => node.remove());
    for (const element of [root, ...root.querySelectorAll('*')]) {
        for (const name of element.getAttributeNames()) {
            if (name.startsWith('on') || name === 'autofocus') {
                element.removeAttribute(name);
            }
        }
    }

    // The attributes in the original HTML may still contain the initial answers.
    const inputs = source.querySelectorAll('input');
    root.querySelectorAll('input').forEach((input, index) => {
        input.setAttribute('value', inputs[index].value);
        input.toggleAttribute('checked', inputs[index].checked);
    });

    const base = source.createElement('base');
    base.href = source.baseURI;
    root.querySelector('head')?.prepend(base);
    return `<!doctype html>${root.outerHTML}`;
}

function printInBrowser(html: string): void {
    // Open during the click, before any asynchronous font or document loading.
    const preview = window.open('', '_blank');
    if (!preview) {
        throw new Error('Allow pop-ups for this site, then select Print again.');
    }
    preview.opener = null;

    const doc = preview.document;
    doc.open();
    doc.write(html);
    const style = doc.createElement('style');
    style.textContent = `
        .worksheet-print-tools {
            position: fixed; z-index: 2147483647; bottom: 0; left: 0; right: 0;
            display: flex; align-items: center; justify-content: center; flex-wrap: wrap;
            gap: 8px 12px; padding: 8px 12px; background: #fff; color: #172033;
            border-top: 1px solid #aab4c5; font: 16px system-ui, sans-serif;
        }
        .worksheet-print-tools button { font: inherit; min-height: 44px; padding: 0 16px; }
        @media screen { body { padding-bottom: max(84px, env(safe-area-inset-bottom)) !important; } }
        @media print { .worksheet-print-tools { display: none !important; } }
    `;
    doc.head.append(style);
    const toolbar = doc.createElement('aside');
    toolbar.className = 'worksheet-print-tools';
    toolbar.setAttribute('aria-label', 'Print options');
    const printButton = doc.createElement('button');
    printButton.type = 'button';
    printButton.textContent = 'Print';
    const instructions = doc.createElement('span');
    instructions.textContent = fallbackInstructions;
    toolbar.append(printButton, instructions);
    doc.body.append(toolbar);
    printButton.addEventListener('click', () => preview.print());
    preview.addEventListener('load', () => {
        void doc.fonts.ready.then(() => {
            if (!preview.closed) preview.print();
        });
    }, { once: true });
    doc.close();
}

export function printWorksheet(frame: HTMLIFrameElement | null): void {
    const source = frame?.contentDocument;
    if (!source?.body || source.readyState !== 'complete' || source.URL !== frame?.src) {
        window.alert('The worksheet is still loading. Wait for it to open, then try Print again.');
        return;
    }

    try {
        const html = buildPrintDocument(source);
        if (hasNativeWorksheetDocuments()) {
            void WorksheetDocuments.print({ title: source.title, html }).catch((error: Error) => {
                window.alert(error.message || 'Printing is unavailable. Please try again.');
            });
            return;
        }
        printInBrowser(html);
    } catch (error) {
        window.alert(error instanceof Error ? error.message : 'Printing is unavailable. Please try again.');
    }
}

export function connectWorksheetDocumentActions(frame: HTMLIFrameElement | null): void {
    const worksheetWindow = frame?.contentWindow;
    const worksheetDocument = frame?.contentDocument;
    if (!worksheetWindow || !worksheetDocument || worksheetDocument.URL !== frame.src) return;

    worksheetWindow.print = () => printWorksheet(frame);
    if (!hasNativeWorksheetDocuments()) return;

    worksheetDocument.addEventListener('click', (event) => {
        const anchor = (event.target as Element | null)?.closest?.('a[download]') as HTMLAnchorElement | null;
        if (!anchor?.href.startsWith('blob:') || !anchor.download.toLowerCase().endsWith('.html')) return;

        // Capture the bytes before the worksheet revokes its temporary download URL.
        event.preventDefault();
        void worksheetWindow.fetch(anchor.href)
            .then((response) => saveNativeWorksheet(response, anchor.download))
            .catch((error: Error) => window.alert(error.message || 'Android could not save the worksheet.'));
    }, { capture: true });
}
