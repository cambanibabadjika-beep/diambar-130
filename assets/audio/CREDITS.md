# Crédits audio — enregistrements réels (domaine public / CC0)

Tous les échantillons réels utilisés par le moteur audio (`js/audio.js`) sont sous **CC0 1.0**
(domaine public, aucune attribution requise — crédits donnés par courtoisie).

| Fichier | Son | Source | Auteur | Licence |
|---|---|---|---|---|
| `25mm_gatling.mp3` | *Gatling Gun Close.wav* — enregistrement de terrain (HHB Portadrive + Sanken CSS5) | https://freesound.org/people/mikewest/sounds/239596/ | mikewest | CC0 1.0 |
| `40mm_autocannon.mp3` | *Autocannon Three Shot Burst* — canon 25 mm M242 Bushmaster (B-roll US Marines, LAV-25 live-fire, Norvège 2016) | https://freesound.org/people/qubodup/sounds/854186/ | qubodup | CC0 1.0 |
| `105mm_howitzer.mp3` | *GUNArtl_69thFieldArtilleryGun01* — obusier de campagne 105 mm du 69th Field Artillery | https://freesound.org/people/InMotionAudio/sounds/702245/ | InMotionAudio | CC0 1.0 |
| `impact_40mm.mp3` | Explosion réelle (impact) | projet | — | — |
| `impact_105mm.mp3` | Explosion réelle (impact lourd) | projet | — | — |

## Comment ils sont utilisés

- **25 mm GAU-12** : tranche de 135 ms prélevée sur un coup isolé de `25mm_gatling.mp3`, tirée au hasard
  parmi 12 départs (`sampleVariants.gatling`), ralentie à 0,84–0,92× pour la masse du 25 mm.
- **40 mm Bofors** : un des 3 coups de `40mm_autocannon.mp3` (`sampleVariants.autocannon`), ralenti à
  0,78–0,84×, + deux échos de vallée discrets.
- **105 mm M102** : coup unique de `105mm_howitzer.mp3` (0,94–1,0×) + trois échos de vallée discrets.

L'ancien fichier `105mm.mp3` (contenait deux tirs successifs) n'est plus référencé par le moteur.
