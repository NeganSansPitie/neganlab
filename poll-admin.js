(() => {
 const cfg=window.POLL_CONFIG||{},msg=document.getElementById("admin-message"),login=document.getElementById("login-panel"),editor=document.getElementById("editor-panel");
 if(!cfg.url||!cfg.publishableKey){msg.textContent="Le tableau de bord attend la configuration de la base de données.";return}
 const db=window.supabase.createClient(cfg.url,cfg.publishableKey),rows=document.getElementById("option-editor"),management=document.getElementById("poll-management");
 const esc=s=>String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const row=()=>{const d=document.createElement("fieldset");d.className="option-edit";d.innerHTML='<legend>Film proposé</legend><label>Nom du film<input class="movie-name" maxlength="100" required></label><label>Année<input class="movie-year" type="number" min="1888" max="2100" placeholder="2018" required></label><label>Genre<input class="movie-genre" maxlength="60" placeholder="Thriller psychologique" required></label><label>Format de l’affiche<select class="movie-ratio"><option>1:1</option><option>9:16</option></select></label><label class="wide">Résumé<textarea class="movie-synopsis" maxlength="300" placeholder="Décris brièvement le film…" required></textarea></label><label class="wide">Ambiance<textarea class="movie-ambiance" maxlength="180" placeholder="Tension, mystère et suspense…" required></textarea></label><label class="wide">Photo du film<input class="movie-file" type="file" accept="image/*" required></label><button type="button" class="remove-option">Retirer ce film</button>';d.querySelector(".remove-option").onclick=()=>{if(rows.children.length>2)d.remove();else msg.textContent="Le sondage doit proposer au moins deux films.";};rows.append(d)};
 row();row();document.getElementById("add-option").onclick=()=>row();
 async function loadManagedPolls(){
   management.innerHTML="<p>Chargement des sondages…</p>";
   const {data,error}=await db.from("polls").select("id,question,status,created_at").order("created_at",{ascending:false});
   if(error){management.textContent="Impossible de charger la liste des sondages.";return}
   if(!data?.length){management.innerHTML="<p>Aucun sondage pour le moment.</p>";return}
   management.innerHTML=data.map(p=>'<article class="managed-poll"><div><strong>'+esc(p.question)+'</strong><span class="poll-status">'+(p.status==="published"?"Publié":p.status==="closed"?"Terminé":"Brouillon")+'</span></div><button class="poll-button secondary reset-poll" type="button" data-poll="'+esc(p.id)+'">Réinitialiser les votes</button></article>').join("");
   management.querySelectorAll(".reset-poll").forEach(button=>button.onclick=async()=>{
     const question=data.find(p=>p.id===button.dataset.poll)?.question||"ce sondage";
     if(!confirm("Effacer tous les votes de « "+question+" » ? Cette action ne peut pas être annulée."))return;
     button.disabled=true;msg.textContent="Réinitialisation des votes…";
     const {data:deleted,error}=await db.rpc("reset_poll_votes",{p_poll_id:button.dataset.poll});
     if(error){msg.textContent="Réinitialisation impossible : "+error.message;button.disabled=false;return}
     msg.textContent=Number(deleted||0)+" vote(s) supprimé(s). Le sondage est prêt à repartir.";
   });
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
  msg.textContent="Sondage publié !";e.target.reset();rows.innerHTML="";row();row();loadManagedPolls();
 };
})();
