import forest from './forest.webp'
import snow from './region-art/snow.png'
import ruins from './region-art/ruins.jpg'
import cave from './region-art/cave.svg'
import sea from './region-art/sea.svg'
import volcano from './region-art/volcano.svg'
import lake from './region-art/lake.svg'

const art = { forest, snow, ruins, cave, sea, volcano, lake }
export const gymScene = { stone: 'cave', water: 'lake', fire: 'volcano' }

export function regionArtStyle(id) {
  return {
    '--region-image': `url("${art[id] || forest}")`,
    '--region-fallback': `url("${forest}")`,
  }
}

export function preloadRegionArt(id) {
  return new Promise((resolve) => {
    const image = new Image()
    const finish = () => {
      clearTimeout(timeout)
      image.onload = image.onerror = null
      resolve()
    }
    const timeout = setTimeout(finish, 1800)
    image.onload = image.onerror = finish
    image.src = art[id] || forest
  })
}
