const { Buffer } = require('node:buffer');
const { EventEmitter } = require('node:events');
const { PassThrough, Readable, Writable } = require('node:stream');
const { buffer } = require('node:stream/consumers');
const { ReadableStream } = require('node:stream/web');
const { Minipass } = require('minipass');
const tar = require('./dist/commonjs/server/index.min.js');

function create(options, files) {
  const result = tar.create(options, files);
  if (!(result instanceof ReadableStream)) return result;
  const stream = Readable.fromWeb(result);
  stream.concat = () => buffer(stream);
  return stream;
}

function extract(options, files) {
  if (options.file || options.f || options.input !== undefined) return tar.extract(options, files);
  const input = new PassThrough();
  const completed = tar.extract({ ...options, input: input.iterator({ destroyOnReturn: false }) }, files);
  const stream = new Writable({
    write(chunk, encoding, done) {
      input.write(chunk, encoding, done);
    },
    final(done) {
      input.end();
      completed.then(() => done(), done);
    },
    destroy(error, done) {
      input.destroy();
      done(error);
    },
  });
  completed.then(() => input.resume(), error => stream.destroy(error));
  stream.once('finish', () => stream.emit('end'));
  return stream;
}

function list(options, files) {
  if (options.file || options.f || options.input !== undefined) return tar.list(options, files);
  const stream = new EventEmitter();
  stream.end = input => {
    const { filter, onentry, onReadEntry, onEntry, ...settings } = options;
    try {
      tar.listSync(
        {
          ...settings,
          input,
          onEntry(entry) {
            let body;
            const getBody = () => (body ??= new Minipass());
            const legacyEntry = {
              path: entry.path,
              size: entry.size,
              mode: entry.mode,
              type: entry.type,
              concat: () => getBody().concat(),
              on: (event, listener) => getBody().on(event, listener),
              resume: () => {},
            };
            if (!filter || filter(entry.path, legacyEntry)) {
              (onEntry ?? onReadEntry ?? onentry)?.(legacyEntry);
            }
            if (body) body.end(Buffer.from(entry.bytes()));
          },
        },
        files,
      );
    } catch (error) {
      stream.emit('error', error);
      return stream;
    }
    stream.emit('end');
    return stream;
  };
  return stream;
}

module.exports = { ...tar, c: create, create, t: list, list, x: extract, extract };
