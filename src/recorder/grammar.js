import { isMaskedReplayTag } from './privacy.js';

export const REPLAY_GRAMMAR_HEADER = 'X-Umami-Replay-Grammar';
export const REPLAY_GRAMMAR_VERSION = 'rrweb-2.2-masked-v1';

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fields = (value, allowed) =>
  object(value) && Object.keys(value).every(key => allowed.includes(key));
const empty = value => fields(value, []);
const numeric = Number.isFinite;
const id = value => Number.isSafeInteger(value) && value >= -1;
const optional = (value, validator) => value === undefined || validator(value);
const list = (value, validator) => Array.isArray(value) && value.every(validator);
const blank = value => value === '';
const bool = value => typeof value === 'boolean';
const coordinates = value => numeric(value.x) && numeric(value.y);
const dimension = value => numeric(value) && value >= 0;

const nodeFields = ['type', 'id', 'rootId', 'isShadow'];

function isNode(node) {
  if (
    !object(node) ||
    !id(node.id) ||
    !optional(node.rootId, id) ||
    !optional(node.isShadow, bool)
  ) {
    return false;
  }

  switch (node.type) {
    case 0:
      return fields(node, [...nodeFields, 'childNodes']) && list(node.childNodes, isNode);
    case 1:
      return fields(node, [...nodeFields, 'textContent']) && optional(node.textContent, blank);
    case 2:
      return (
        fields(node, [...nodeFields, 'tagName', 'isSVG', 'attributes', 'childNodes']) &&
        isMaskedReplayTag(node.tagName) &&
        optional(node.isSVG, bool) &&
        empty(node.attributes) &&
        list(node.childNodes, isNode)
      );
    case 3:
    case 4:
    case 5:
      return fields(node, [...nodeFields, 'textContent']) && blank(node.textContent);
    default:
      return false;
  }
}

function isMutation(data) {
  return (
    fields(data, ['source', 'texts', 'attributes', 'removes', 'adds']) &&
    list(data.texts, item => fields(item, ['id', 'value']) && id(item.id) && blank(item.value)) &&
    empty(data.attributes) &&
    list(
      data.removes,
      item =>
        fields(item, ['parentId', 'id', 'isShadow']) &&
        id(item.parentId) &&
        id(item.id) &&
        optional(item.isShadow, bool),
    ) &&
    list(
      data.adds,
      item =>
        fields(item, ['parentId', 'previousId', 'nextId', 'node']) &&
        id(item.parentId) &&
        optional(item.previousId, value => value === null || id(value)) &&
        (item.nextId === null || id(item.nextId)) &&
        isNode(item.node),
    )
  );
}

function isIncremental(data) {
  switch (data.source) {
    case 0:
      return isMutation(data);
    case 1:
    case 6:
    case 12:
      return (
        fields(data, ['source', 'positions']) &&
        list(
          data.positions,
          point =>
            fields(point, ['x', 'y', 'id', 'timeOffset']) &&
            coordinates(point) &&
            id(point.id) &&
            numeric(point.timeOffset),
        )
      );
    case 2:
      return (
        fields(data, ['source', 'type', 'id', 'x', 'y']) &&
        Number.isInteger(data.type) &&
        data.type >= 0 &&
        data.type <= 10 &&
        id(data.id) &&
        optional(data.x, numeric) &&
        optional(data.y, numeric)
      );
    case 3:
      return fields(data, ['source', 'id', 'x', 'y']) && id(data.id) && coordinates(data);
    case 4:
      return (
        fields(data, ['source', 'width', 'height']) &&
        dimension(data.width) &&
        dimension(data.height)
      );
    case 5:
      return fields(data, ['source', 'id', 'text']) && id(data.id) && blank(data.text);
    default:
      return false;
  }
}

export function isMaskedReplayEvent(event) {
  if (
    !fields(event, ['type', 'timestamp', 'data']) ||
    !Number.isSafeInteger(event.timestamp) ||
    event.timestamp <= 0 ||
    !object(event.data)
  )
    return false;

  const { data } = event;
  switch (event.type) {
    case 0:
    case 1:
      return empty(data);
    case 2:
      return (
        fields(data, ['node', 'initialOffset']) &&
        data.node?.type === 0 &&
        isNode(data.node) &&
        fields(data.initialOffset, ['left', 'top']) &&
        numeric(data.initialOffset.left) &&
        numeric(data.initialOffset.top)
      );
    case 3:
      return isIncremental(data);
    case 4:
      return (
        fields(data, ['href', 'width', 'height']) &&
        blank(data.href) &&
        dimension(data.width) &&
        dimension(data.height)
      );
    case 5:
      return fields(data, ['payload']) && empty(data.payload);
    default:
      return false;
  }
}
