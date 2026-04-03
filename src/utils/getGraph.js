import { randomUUID } from 'crypto';

const RADII = { 1: 0, 2: 400, 3: 700 };

function getPositions(nodes) {
  const byLevel = {};
  for (const node of nodes) {
    if (!byLevel[node.level]) byLevel[node.level] = [];
    byLevel[node.level].push(node);
  }

  const positions = {};
  for (const [level, levelNodes] of Object.entries(byLevel)) {
    const radius = RADII[level] ?? Number(level) * 400;
    const count = levelNodes.length;
    levelNodes.forEach((node, i) => {
      if (radius === 0) {
        positions[node.id] = [0, 0];
      } else {
        // Start from top (-PI/2) and distribute evenly
        const angle = (2 * Math.PI * i) / count - Math.PI / 2;
        positions[node.id] = [radius * Math.cos(angle), radius * Math.sin(angle)];
      }
    });
  }
  return positions;
}

function getDirection(fromPos, toPos) {
  const dx = toPos[0] - fromPos[0];
  const dy = toPos[1] - fromPos[1];
  const angle = Math.atan2(dy, dx) * (180 / Math.PI);
  if (angle >= -45 && angle < 45) return 'right';
  if (angle >= 45 && angle < 135) return 'bottom';
  if (angle >= -135 && angle < -45) return 'top';
  return 'left';
}

const OPPOSITE = { right: 'left', left: 'right', top: 'bottom', bottom: 'top' };

/**
 * Converts a graph from the left_data format to the Liveblocks meshList format.
 *
 * @param {{ left_data: { graph: { nodes: object[], relations: object[] } } }} input
 * @returns {{ graph: { meshList: object } }}
 */
function convertGraphToMeshList(input) {
  const graph = input?.left_data?.graph;
  if (!graph) throw new Error('Input must have left_data.graph');

  const { nodes = [], relations = [] } = graph;

  const positions = getPositions(nodes);
  const nodeById = Object.fromEntries(nodes.map(n => [n.id, n]));

  const meshList = {};
  let order = 0;

  // Nodes → SlotHtml
  for (const node of nodes) {
    meshList[node.id] = {
      data: {
        category: node.category,
        description: node.description,
        level: node.level,
        title: node.label,
      },
      entityType: 'SlotHtml',
      position: positions[node.id],
      subEntity: 'graphNode',
      id: node.id,
      order: order++,
    };
  }

  // Relations → Connection
  for (const relation of relations) {
    const id = randomUUID();
    const fromPos = positions[relation.source];
    const toPos = positions[relation.target];

    if (!fromPos || !toPos) continue;

    const fromPoint = getDirection(fromPos, toPos);
    const toPoint = OPPOSITE[fromPoint];

    const fromNode = nodeById[relation.source];
    const toNode = nodeById[relation.target];
    const isLevel1to2 = fromNode?.level === 1 && toNode?.level === 2;

    const connection = {
      entityType: 'Connection',
      fromElementId: relation.source,
      fromPoint,
      position: [0, 0],
      toElementId: relation.target,
      toPoint,
      id,
      order: order++,
    };

    if (isLevel1to2) {
      connection.line = 'straight';
      connection.style = 'dashed-animated';
    }

    meshList[id] = connection;
  }

  return { graph: { meshList } };
}

/**
 * Converts a Liveblocks meshList back to the left_data graph format.
 *
 * @param {{ graph: { meshList: object } }} input - Liveblocks storage shape
 * @returns {{ left_data: { graph: { categories: string[], nodes: object[], relations: object[] } } }}
 */
function convertMeshListToGraph(input) {
  const meshList = input?.graph?.meshList;
  if (!meshList) return null

  const nodes = [];
  const relations = [];

  const levelById = {};

  for (const item of Object.values(meshList)) {
    if (item.entityType === 'SlotHtml' && item.subEntity === 'graphNode') {
      const node = {
        id: item.id,
        label: item.data?.title ?? '',
        level: item.data?.level ?? 1,
        properties: {},
        category: item.data?.category ?? '',
        description: item.data?.description ?? '',
      };
      nodes.push(node);
      levelById[item.id] = node.level;
    }
  }

  for (const item of Object.values(meshList)) {
    if (item.entityType === 'Connection') {
      const fromLevel = levelById[item.fromElementId];
      const toLevel = levelById[item.toElementId];
      const type = fromLevel != null && toLevel != null && fromLevel < toLevel ? 'has' : 'connects_to';

      relations.push({
        type,
        source: item.fromElementId,
        target: item.toElementId,
        description: '',
      });
    }
  }

  nodes.sort((a, b) => a.level - b.level);

  const categories = [...new Set(nodes.map(n => n.category).filter(Boolean))];

  return { categories, nodes, relations };
}

export { convertGraphToMeshList, convertMeshListToGraph };
