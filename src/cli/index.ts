#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { generateTypes, type Document } from './generate.js';

const HELP = `Writes the TypeScript types of a FlashAPI server.

  flashapi-types <openapi.json, address or file> [-o src/entities.ts]

  -o, --output <file>    Where to write (default: the terminal)
  -H, --header <header>  Sent with the request, can be repeated: -H "Authorization: Bearer ..."
      --check            Write nothing, fail when the file is out of date (for CI)
  -h, --help

Addresses: Spring http://localhost:8080/api/docs/openapi.json, FastAPI http://localhost:8000/openapi.json,
Flask and Django http://localhost:8000/api/openapi.json`;

async function read(source: string, headers: string[]): Promise<Document> {
  if (!/^https?:\/\//i.test(source)) return JSON.parse(await readFile(source, 'utf8')) as Document;
  const sent = new Headers();
  for (const header of headers) {
    const colon = header.indexOf(':');
    if (colon < 1) throw new Error(`Not a header: ${header}`);
    sent.append(header.slice(0, colon).trim(), header.slice(colon + 1).trim());
  }
  const response = await fetch(source, { headers: sent, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${source} answers ${response.status} ${response.statusText}`);
  return await response.json() as Document;
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      output: { type: 'string', short: 'o' },
      header: { type: 'string', short: 'H', multiple: true },
      check: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help || positionals.length !== 1) {
    console.log(HELP);
    if (!values.help) process.exitCode = 1;
    return;
  }
  if (values.check && !values.output) throw new Error('--check needs --output');
  const types = generateTypes(await read(positionals[0]!, values.header ?? []));
  if (!values.output) {
    process.stdout.write(types);
  } else if (values.check) {
    const current = await readFile(values.output, 'utf8').catch(() => '');
    if (current.replace(/\r\n/g, '\n') !== types) throw new Error(`${values.output} is out of date: run flashapi-types again`);
  } else {
    await writeFile(values.output, types);
  }
}

main().catch((error: unknown) => {
  const { message, cause } = error as Error & { cause?: Error & { code?: string } };
  const reason = cause?.code ?? cause?.message;
  console.error(`flashapi-types: ${message}${reason ? ` (${reason})` : ''}`);
  process.exitCode = 1;
});
