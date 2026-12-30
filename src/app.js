// Vérification des widgets de la page actuelle
const modelsView = document.getElementById('models-viewer');
if (!modelsView) {
  alert('Le widget models-viewer n\\existe pas.');

}

console.log(`Widgets trouvés dans model-list: ${modelsView.querySelectorAll('[data-structure]').length}`);
if (modelsView.querySelectorAll('[data-structure]').length > 0) {
  const hasNameWidget = modelsView.querySelector('[data-structure=name]');
  console.log('Vérifications du widget "name":');
  if (hasNameWidget) {
    console.log('  - Existence du widget "name" : SŒUR');
    
    const hasModePretrained = hasNameWidget.querySelector('[data-mode="mode-pre-trained"]');
    console.log(`  - Présence du widget "mode-pre-trained" : ${hasModePretrained ? 'SŒUR' : 'Faux'} (${hasModePretrained ? 'src/.../' + dom.id : ''})`);
    
    const hasNameOption = hasNameWidget.querySelector('[data-mode="option-model-name"]');
    console.log(`  - Présence du widget "option-model-name" : ${hasNameOption ? 'SŒUR' : 'Faux'} (${hasNameOption ? 'src/.../' + dom.id : ''})`);
    
    // Vérification du champ name input sur la page (pas de validation)
    const nameInput = modelsView.querySelector('[data-structure=name-input]');
    console.log(`  - Présence du widget "name-input" avec validation : ${!nameInput ? 'SŒUR' : 'Faux'} (${nameInput ? 'src/.../' + dom.id : ''})`);
    
    // Vérification des widgets de noms (nom, mode-pre-trained, option-model-name)
    const nameWidget = hasNameWidget ? hasNameWidget : '';
    if (nameWidget) {
      console.log('  - Widget "nom" :');
      const n = nameWidget.querySelector('[data-structure=name]');
      const m = n.querySelector('[data-mode="mode-pre-trained"]');
      const o = n.querySelector('[data-mode="option-model-name"]');
      if (n && m && o) {
        console.log(`    - Nom : ${!o ? 'SŒUR' : 'Faux'} (${o ? 'src/.../' + dom.id : ''})`);
        console.log(`    - Mode pré-entraînement : ${!m ? 'SŒUR' : 'Faux'} (${m ? 'src/.../' + dom.id : ''})`);
      } else {
        if (!o) {
          console.warn('  ⚠️ Le widget "nom" n\\a pas d\\option option-model-name')
        } else {
          console.warn(`  ⚠️ Nom du modèle a été ajouté à la page sans l\\'option option-model-name`)
        }
      }
    }
  }
}

// Vérification si le champ nombreModèle est présent sur les widgets de noms
const nameWidget = modelsView.querySelector('[data-structure=name]');
if (nameWidget) {
  const hasNameOption = nameWidget.querySelector('[data-mode="option-model-name"]');
  if (hasNameOption) {
    console.log('✓ Le champ "option-model-name" est présent dans le widget de nom du modèle.');
  } else {
    console.log('✗ Il n\\y a pas d\\option sur le widget de noms du modèle.');
    console.log(`  → Le fichier src/app.js sera mis à jour pour ajouter cette option`)
  }
}

// Écran "pages" avec widgets supplémentaires
const page1 = document.getElementById('page-viewer');
if (page1) {
  console.log('✓ Widget "page-viewer" trouvé dans models-viewer');
}

const stat1 = document.getElementById('stat-viewer');
if (stat1) {
  console.log('✓ Widget "stat-viewer" trouvé dans models-viewer');
}

console.log('\nVérifications faites :');
console.log(`- Page models-viewer présente ? ${!!modelsView}`);
console.log(`- Widget "name" existe ? Yes ${hasNameWidget ? '✓' : '✗'}`);
console.log(`- Option mode-pre-trained ? ${hasModePretrained ? '✓' : '✗'}`);
console.log(`- Option option-model-name ? ${hasNameOption ? '✓' : '✗'}`);
