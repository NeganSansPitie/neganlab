(() => {
 const cfg=window.POLL_CONFIG||{},msg=document.getElementById("admin-message"),login=document.getElementById("login-panel"),editor=document.getElementById("editor-panel");
 if(!cfg.url||!cfg.publishableKey){msg.textContent="Le tableau de bord attend la configuration de la base de données.";return}
 const db=window.supabase.createClient(cfg.url,cfg.publishableKey);
 const rows=document.getElementById("option-editor"),management=document.getElementById("poll-management");
 const editPanel=document.getElementById("edit-poll-panel"),editOptions=document.getElementById("edit-option-editor"),editQuestion=document.getElementById("edit-question");
 let editingPollId=null;
 const esc=s=>String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 function uploadRow(){const d=document.createElement("fieldset");d.className="option-edit";d.innerHTML='<legend>Film proposé</legend><label>Nom du film<input class="movie-name" maxlength="100" required></label><label>Année<input class="movie-year" type="number" min="1888" max="2100" placeholder="2018" required></label><label>Genre<input class="movie-genre" maxlength="60" placeholder="Thriller psychologique" required></label><label>Format de l’affiche<select class="movie-ratio"><option>1:1</option><option>9:16</option></select></label><label class="wide">Résumé<textarea class="movie-synopsis" maxlength="300" placeholder="Décris brièvement le film…" required></textarea></label><label class="wide">Ambiance<textarea class="movie-ambiance" maxlength="180" placeholder="Tension, mystère et suspense…" required></textarea></label><label class="wide">Photo du film<input class="movie-file" type="file" accept="image/*" required></label><button type="button" class="remove-option">Retirer ce film</button>';d.querySelector(".remove-option").onclick=()=>{if(rows.children.length>2)d.remove();else msg.textContent="Le sondage doit proposer au moins deux films.";};rows.append(d)}
 uploadRow();uploadRow();document.getElementById("add-option").onclick=uploadRow;
 async function loadManagedPolls(){
  management.innerHTML="<p>Chargement des sondages…</p>";
  const {data,error}=await db.from("polls").select("id,question,status,created_at").order("created_at",{ascending:false});
  if(error){management.textContent="Impossible de charger la liste des sondages.";return}
  if(!data?.length){management.innerHTML="<p>Aucun sondage pour le moment.</p>";return}
  management.innerHTML=data.map(p=>'<article class="managed-poll"><div><strong>'+esc(p.question)+'</strong><span class="poll-status">'+(p.status==="published"?"Publié":p.status==="closed"?"Terminé":"Brouillon")+'</span></div><div class="managed-actions"><button class="poll-button secondary edit-poll" type="button" data-poll="'+esc(p.id)+'">Modifier</button><button class="poll-button secondary reset-poll" type="button" data-poll="'+esc(p.id)+'">Réinitialiser les votes</button><button class="poll-button secondary delete-poll" type="button" data-poll="'+esc(p.id)+'">Supprimer le sondage</button></div></article>').join("");
  management.querySelectorAll(".edit-poll").forEach(button=>button.onclick=()=>openEditPoll(button.dataset.poll));
  management.querySelectorAll(".delete-poll").forEach(button=>button.onclick=async()=>{
   const poll=data.find(p=>p.id===button.dataset.poll);
   if(!poll)return;
   if(!confirm("Supprimer définitivement le sondage « "+poll.question+" » ? Les films, affiches et votes associés seront supprimés. Cette action est irréversible."))return;
   button.disabled=true;msg.textContent="Suppression du sondage…";
   const {data:options,error:optionsError}=await db.from("poll_options").select("id,image_url").eq("poll_id",poll.id);
   if(optionsError){msg.textContent="Impossible de récupérer les films : "+optionsError.message;button.disabled=false;return}
   const {error:resetError}=await db.rpc("reset_poll_votes",{p_poll_id:poll.id});
   if(resetError){msg.textContent="Impossible de supprimer les votes : "+resetError.message;button.disabled=false;return}
   if(options?.length){
    const {error:deleteOptionsError}=await db.from("poll_options").delete().eq("poll_id",poll.id);
    if(deleteOptionsError){msg.textContent="Impossible de supprimer les films : "+deleteOptionsError.message;button.disabled=false;return}
   }
   const {error:deletePollError}=await db.from("polls").delete().eq("id",poll.id);
   if(deletePollError){msg.textContent="Impossible de supprimer le sondage : "+deletePollError.message;button.disabled=false;return}
   for(const option of options||[])await removePoster(option.image_url);
   if(editingPollId===poll.id){editPanel.hidden=true;editingPollId=null;editOptions.innerHTML=""}
   msg.textContent="Sondage « "+poll.question+" » supprimé avec ses films et ses votes.";
   await loadManagedPolls();
  });
  management.querySelectorAll(".reset-poll").forEach(button=>button.onclick=async()=>{
   const question=data.find(p=>p.id===button.dataset.poll)?.question||"ce sondage";
   if(!confirm("Effacer tous les votes de « "+question+" » ? Cette action ne peut pas être annulée."))return;
   button.disabled=true;msg.textContent="Réinitialisation des votes…";
   const {data:deleted,error}=await db.rpc("reset_poll_votes",{p_poll_id:button.dataset.poll});
   if(error){msg.textContent="Réinitialisation impossible : "+error.message;button.disabled=false;return}
   msg.textContent=Number(deleted||0)+" vote(s) supprimé(s). Le sondage est prêt à repartir.";
  });
 }
 function filePathFromUrl(url){const marker="/storage/v1/object/public/movie-posters/";const pos=(url||"").indexOf(marker);if(pos<0)return null;try{return decodeURIComponent(url.slice(pos+marker.length))}catch{return url.slice(pos+marker.length)}}
 async function removePoster(url){const path=filePathFromUrl(url);if(path)await db.storage.from("movie-posters").remove([path])}
 async function uploadPoster(pollId,file){const path=pollId+"/"+crypto.randomUUID()+"-"+file.name.replace(/[^a-zA-Z0-9._-]/g,"_");const {error}=await db.storage.from("movie-posters").upload(path,file,{upsert:false,contentType:file.type});if(error)throw error;return db.storage.from("movie-posters").getPublicUrl(path).data.publicUrl}
 function editOption(o){
  const field=document.createElement("fieldset");field.className="option-edit edit-option";field.dataset.optionId=o?.id||"";field.dataset.imageUrl=o?.image_url||"";
  field.innerHTML='<legend>Film</legend><label>Nom du film<input class="edit-name" maxlength="100" required></label><label>Année<input class="edit-year" type="number" min="1888" max="2100" required></label><label>Genre<input class="edit-genre" maxlength="60" required></label><label>Format de l’affiche<select class="edit-ratio"><option>1:1</option><option>9:16</option></select></label><label class="wide">Résumé<textarea class="edit-synopsis" maxlength="300" required></textarea></label><label class="wide">Ambiance<textarea class="edit-ambiance" maxlength="180" required></textarea></label><label class="wide">'+(o?"Remplacer l’affiche (facultatif)":"Affiche du nouveau film")+'<input class="edit-file" type="file" accept="image/*" '+(o?"":"required")+'></label><div class="edit-actions"><button class="poll-button save-edit-option" type="button">'+(o?"Enregistrer ce film":"Ajouter ce film")+'</button><button class="poll-button secondary remove-edit-option" type="button">'+(o?"Retirer ce film":"Annuler")+'</button></div>';
  if(o){field.querySelector(".edit-name").value=o.title||"";field.querySelector(".edit-year").value=o.release_year||"";field.querySelector(".edit-genre").value=o.genre||"";field.querySelector(".edit-ratio").value=o.aspect_ratio||"1:1";field.querySelector(".edit-synopsis").value=o.synopsis||"";field.querySelector(".edit-ambiance").value=o.ambiance||""}
  field.querySelector(".save-edit-option").onclick=()=>saveEditOption(field);
  field.querySelector(".remove-edit-option").onclick=()=>removeEditOption(field);
  editOptions.append(field);
 }
 async function openEditPoll(id){
  const {data:poll,error}=await db.from("polls").select("id,question").eq("id",id).single();
  if(error){msg.textContent="Impossible d’ouvrir ce sondage : "+error.message;return}
  const {data:options,error:optionError}=await db.from("poll_options").select("id,title,release_year,genre,synopsis,ambiance,image_url,aspect_ratio").eq("poll_id",id);
  if(optionError){msg.textContent="Impossible de charger les films : "+optionError.message;return}
  editingPollId=id;editQuestion.value=poll.question;editOptions.innerHTML="";(options||[]).forEach(o=>editOption(o));editPanel.hidden=false;editPanel.scrollIntoView({behavior:"smooth",block:"start"});
 }
 document.getElementById("edit-poll-form").onsubmit=async e=>{e.preventDefault();if(!editingPollId)return;const {error}=await db.from("polls").update({question:editQuestion.value.trim()}).eq("id",editingPollId);if(error){msg.textContent="Impossible d’enregistrer la question : "+error.message;return}msg.textContent="Question du sondage mise à jour.";loadManagedPolls()};
 document.getElementById("edit-add-option").onclick=()=>editOption(null);
 document.getElementById("close-edit-poll").onclick=()=>{editPanel.hidden=true;editingPollId=null;editOptions.innerHTML=""};
 async function saveEditOption(field){
  const title=field.querySelector(".edit-name").value.trim(),year=Number(field.querySelector(".edit-year").value),genre=field.querySelector(".edit-genre").value.trim(),synopsis=field.querySelector(".edit-synopsis").value.trim(),ambiance=field.querySelector(".edit-ambiance").value.trim(),file=field.querySelector(".edit-file").files[0];
  if(!title||!year||!genre||!synopsis||!ambiance||(!field.dataset.optionId&&!file)){msg.textContent="Complète les informations du film et ajoute son affiche.";return}
  const button=field.querySelector(".save-edit-option");button.disabled=true;msg.textContent="Enregistrement du film…";
  let imageUrl=field.dataset.imageUrl;
  if(file){try{imageUrl=await uploadPoster(editingPollId,file)}catch(error){msg.textContent="Échec du téléversement : "+error.message;button.disabled=false;return}}
  const item={title,release_year:year,genre,synopsis,ambiance,image_url:imageUrl,aspect_ratio:field.querySelector(".edit-ratio").value};
  let error;
  if(field.dataset.optionId){({error}=await db.from("poll_options").update(item).eq("id",field.dataset.optionId))}
  else{item.poll_id=editingPollId;const result=await db.from("poll_options").insert(item).select("id").single();error=result.error;if(!error)field.dataset.optionId=result.data.id}
  if(error){msg.textContent="Impossible d’enregistrer le film : "+error.message;button.disabled=false;return}
  const oldUrl=field.dataset.imageUrl;field.dataset.imageUrl=imageUrl;
  if(file&&oldUrl&&oldUrl!==imageUrl)removePoster(oldUrl);
  field.querySelector(".edit-file").value="";field.querySelector(".edit-file").required=false;field.querySelector(".save-edit-option").textContent="Enregistrer ce film";field.querySelector(".remove-edit-option").textContent="Retirer ce film";field.querySelector("legend").textContent="Film";button.disabled=false;
  msg.textContent="Film enregistré.";loadManagedPolls();
 }
 async function removeEditOption(field){
  const id=field.dataset.optionId;
  if(!id){field.remove();msg.textContent="Ajout annulé.";return}
  const saved=[...editOptions.querySelectorAll('.edit-option[data-option-id]:not([data-option-id=""])')];
  if(saved.length<=2){msg.textContent="Un sondage doit garder au moins deux films.";return}
  const title=field.querySelector(".edit-name").value||"ce film";
  if(!confirm("Retirer « "+title+" » ? Ses votes seront supprimés avec le film."))return;
  const {error}=await db.from("poll_options").delete().eq("id",id);
  if(error){msg.textContent="Impossible de retirer le film : "+error.message;return}
  removePoster(field.dataset.imageUrl);field.remove();msg.textContent="Film retiré et votes associés supprimés.";loadManagedPolls();
 }
 async function session(){const {data:{session}}=await db.auth.getSession();login.hidden=!!session;editor.hidden=!session;if(session)loadManagedPolls()}
 db.auth.onAuthStateChange((_event,session)=>{login.hidden=!!session;editor.hidden=!session;if(session)loadManagedPolls()});session();
 document.getElementById("login-form").onsubmit=async e=>{e.preventDefault();msg.textContent="Connexion…";const {error}=await db.auth.signInWithPassword({email:document.getElementById("admin-email").value,password:document.getElementById("admin-password").value});msg.textContent=error?"Connexion refusée. Vérifie ton compte administrateur.":""};
 document.getElementById("logout").onclick=()=>db.auth.signOut();
 document.getElementById("poll-form").onsubmit=async e=>{
  e.preventDefault();const inputs=[...rows.querySelectorAll(".option-edit")];if(inputs.length<2){msg.textContent="Il faut proposer au moins deux films.";return}
  msg.textContent="Création du sondage…";
  const {data:poll,error}=await db.from("polls").insert({question:document.getElementById("question").value,status:"draft"}).select("id").single();if(error){console.error("Échec création sondage :",error);msg.textContent="Création impossible : "+error.message;return}
  for(const el of inputs){const file=el.querySelector(".movie-file").files[0],title=el.querySelector(".movie-name").value.trim(),year=Number(el.querySelector(".movie-year").value);
   if(!file||!title||!year){msg.textContent="Complète les informations et choisis une affiche pour chaque film.";return}
   const path=poll.id+"/"+crypto.randomUUID()+"-"+file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
   const up=await db.storage.from("movie-posters").upload(path,file,{upsert:false,contentType:file.type});if(up.error){msg.textContent="Échec du téléversement d'une affiche.";return}
   const {data:{publicUrl}}=db.storage.from("movie-posters").getPublicUrl(path);
   const item={poll_id:poll.id,title,release_year:year,genre:el.querySelector(".movie-genre").value.trim(),synopsis:el.querySelector(".movie-synopsis").value.trim(),ambiance:el.querySelector(".movie-ambiance").value.trim(),image_url:publicUrl,aspect_ratio:el.querySelector(".movie-ratio").value};
   const add=await db.from("poll_options").insert(item);if(add.error){msg.textContent="Impossible d'enregistrer un film. Vérifie que les colonnes de détails ont bien été ajoutées dans Supabase.";return}
  }
  const pub=await db.from("polls").update({status:"published"}).eq("id",poll.id);if(pub.error){msg.textContent="Films enregistrés, mais la publication a échoué.";return}
  msg.textContent="Sondage publié !";e.target.reset();rows.innerHTML="";uploadRow();uploadRow();loadManagedPolls();
 };
})();
